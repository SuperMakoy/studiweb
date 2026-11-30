import "server-only"
import { BackendError } from "@/lib/server-firestore"
import type { LedgerStore } from "./persistent-reservations"

type Limits = { fileBytes:number; accountBytes:number; globalBytes:number; classA:number; classB:number; perMinute:number }
type Global = { schema:1; period:string; validUntil:number; healthy:boolean; uploads:boolean; reads:boolean; used:number; a:number; b:number }
type Account = { schema:1; used:number; minute:number; count:number }
type FileRecord = { schema:1; owner:string; bytes:number; status:"reserved"|"committed"|"deleting"|"removed"; name?:string; mime?:string; sha256?:string }
type Receipt = { schema:1; owner:string; file:string; kind:"upload"|"read"; bytes:number; period:string }
const idOK=(v:string)=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,24}$/.test(v)
const nat=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0
function object(v:unknown):Record<string,unknown>{
  if(!v||typeof v!=="object"||Array.isArray(v))throw new BackendError(503,"Invalid combined ledger")
  return v as Record<string,unknown>
}
function globalState(v:unknown):Global{
  const x=object(v)
  if(x.schema!==1||typeof x.period!=="string"||!nat(x.validUntil)||!nat(x.used)||!nat(x.a)||!nat(x.b)||
    typeof x.healthy!=="boolean"||typeof x.uploads!=="boolean"||typeof x.reads!=="boolean")throw new BackendError(503,"Invalid combined global state")
  return x as Global
}
function accountState(v:unknown):Account{
  const x=object(v)
  if(x.schema!==1||!nat(x.used)||!nat(x.minute)||!nat(x.count))throw new BackendError(503,"Invalid combined account state")
  return x as Account
}
function fileState(v:unknown):FileRecord{
  const x=object(v)
  if(x.schema!==1||typeof x.owner!=="string"||!nat(x.bytes)||x.bytes===0||
    (x.status!=="reserved"&&x.status!=="committed"&&x.status!=="deleting"&&x.status!=="removed"))throw new BackendError(503,"Invalid combined file state")
  return x as FileRecord
}
function receiptState(v:unknown):Receipt{
  const x=object(v)
  if(x.schema!==1||typeof x.owner!=="string"||typeof x.file!=="string"||typeof x.period!=="string"||!nat(x.bytes)||
    (x.kind!=="upload"&&x.kind!=="read"))throw new BackendError(503,"Invalid combined receipt")
  return x as Receipt
}

// A single atomic admission commits storage, operation budget, rate and receipt.
// Only a newly admitted request may reach a future provider adapter.
// This prototype uses a diagnostic store; it does NOT call R2.
export class CombinedStorageGate{
  constructor(private store:LedgerStore,private scope:string,private limits:Limits,private period:string){
    if(!idOK(scope)||!period||!Object.values(limits).every(n=>nat(n)&&n>0))throw new Error("Invalid combined configuration")
  }
  private key(kind:string,id=""){return "gate-"+this.scope+"-"+kind+(id?"-"+id:"")}
  async initialize(validUntil:number,healthy=true){
    if(!nat(validUntil))throw new Error("Invalid expiry")
    const id=this.key("global")
    if(await this.store.get(id))return
    await this.store.commit([{id,version:null,state:{schema:1,period:this.period,validUntil,healthy,uploads:true,reads:true,used:0,a:0,b:0}}])
  }
  async admit(owner:string,file:string,attempt:string,kind:"upload"|"read",bytes:number,now:number,period:string,metadata?:{name:string;mime:string;sha256:string}){
    if(![owner,file,attempt].every(idOK)||!nat(bytes)||!nat(now)||
      (kind!=="upload"&&kind!=="read")||(kind==="upload"&&(bytes===0||bytes>this.limits.fileBytes))||
      (kind==="read"&&bytes!==0))return "invalid-input"
    const gid=this.key("global"),aid=this.key("account",owner),fid=this.key("file",file),rid=this.key("receipt",attempt)
    const minute=Math.floor(now/60000)
    for(let i=0;i<5;i++){
      const [gs,as,fs,rs]=await Promise.all([this.store.get(gid),this.store.get(aid),this.store.get(fid),this.store.get(rid)])
      if(!gs)throw new BackendError(503,"Combined ledger not initialized")
      const g=globalState(gs.state)
      const a=as?accountState(as.state):{schema:1 as const,used:0,minute,count:0}
      if(rs){
        const r=receiptState(rs.state)
        return r.owner===owner&&r.file===file&&r.kind===kind&&r.bytes===bytes&&r.period===period?"duplicate":"id-conflict"
      }
      if(!g.healthy||now>g.validUntil||period!==g.period||period!==this.period)return "meter-unverified"
      if(kind==="upload"&&!g.uploads||kind==="read"&&!g.reads)return "disabled"
      if(kind==="upload"){
        if(fs)return "file-exists"
        if(bytes>this.limits.accountBytes-a.used)return "account-quota"
        if(bytes>this.limits.globalBytes-g.used)return "global-quota"
        if(g.a>=this.limits.classA)return "operation-budget"
      }else{
        if(!fs)return "not-owned-file"
        const f=fileState(fs.state)
        if(f.owner!==owner||f.status!=="committed")return "not-owned-file"
        if(g.b>=this.limits.classB)return "operation-budget"
      }
      if(minute<a.minute)return "meter-unverified"
      const count=minute===a.minute?a.count:0
      if(count>=this.limits.perMinute)return "rate-limit"
      const records:{id:string;version:string|null;state:object}[]=[
        {id:gid,version:gs.version,state:{...g,used:g.used+bytes,a:g.a+(kind==="upload"?1:0),b:g.b+(kind==="read"?1:0)}},
        {id:aid,version:as?.version??null,state:{...a,used:a.used+bytes,minute,count:count+1}},
        {id:rid,version:null,state:{schema:1,owner,file,kind,bytes,period}},
      ]
      if(kind==="upload")records.push({id:fid,version:null,state:{schema:1,owner,bytes,status:"reserved",...metadata}})
      // Every file-state change also updates global state, so a concurrent
      // removal/confirmation conflicts with the global precondition on reads.
      if(await this.store.commit(records))return "admitted"
    }
    throw new BackendError(503,"Combined gate contention; retry same attempt")
  }
  // Trusted server confirmation ONLY; never accept this from a student.
  async confirm(owner:string,file:string,actual:number){
    const gid=this.key("global"),fid=this.key("file",file)
    for(let i=0;i<5;i++){
      const [gs,fs]=await Promise.all([this.store.get(gid),this.store.get(fid)])
      if(!gs||!fs)return "not-owned-file"
      const g=globalState(gs.state),f=fileState(fs.state)
      if(f.owner!==owner||f.status==="removed"||f.status==="deleting")return "not-owned-file"
      if(f.status==="committed")return actual===f.bytes?"confirmed":"size-mismatch"
      const match=nat(actual)&&actual===f.bytes
      if(await this.store.commit([
        {id:gid,version:gs.version,state:{...g,healthy:g.healthy&&match}},
        {id:fid,version:fs.version,state:{...f,status:match?"committed":"reserved"}},
      ]))return match?"confirmed":"size-mismatch"
    }
    throw new BackendError(503,"Confirmation contention")
  }
  // Release only after trusted evidence of absence AND no in-flight writer.
  // Provider cleanup calls themselves must be metered by the future adapter.
  async remove(owner:string,file:string,verified:boolean){
    if(!verified)return "removal-unverified"
    const gid=this.key("global"),fid=this.key("file",file),aid=this.key("account",owner)
    for(let i=0;i<5;i++){
      const [gs,fs,as]=await Promise.all([this.store.get(gid),this.store.get(fid),this.store.get(aid)])
      if(!gs||!fs||!as)return "not-owned-file"
      const g=globalState(gs.state),f=fileState(fs.state),a=accountState(as.state)
      if(f.owner!==owner)return "not-owned-file"
      if(f.status==="removed")return "removed"
      if(g.used<f.bytes||a.used<f.bytes)throw new BackendError(503,"Invalid storage totals")
      if(await this.store.commit([
        {id:gid,version:gs.version,state:{...g,used:g.used-f.bytes}},
        {id:aid,version:as.version,state:{...a,used:a.used-f.bytes}},
        {id:fid,version:fs.version,state:{...f,status:"removed"}},
      ]))return "removed"
    }
    throw new BackendError(503,"Removal contention")
  }
  async beginDelete(owner:string,file:string,now:number,period:string){
    if(![owner,file].every(idOK)||!nat(now))return "invalid-input"
    const gid=this.key("global"),aid=this.key("account",owner),fid=this.key("file",file),minute=Math.floor(now/60000)
    for(let i=0;i<5;i++){
      const [gs,as,fs]=await Promise.all([this.store.get(gid),this.store.get(aid),this.store.get(fid)])
      if(!gs||!as||!fs)return "not-owned-file"
      const g=globalState(gs.state),a=accountState(as.state),f=fileState(fs.state)
      if(f.owner!==owner)return "not-owned-file"
      if(f.status==="removed")return "removed"
      if(f.status!=="committed")return "deletion-unverified"
      if(!g.healthy||now>g.validUntil||period!==g.period||period!==this.period||minute<a.minute)return "meter-unverified"
      if(!g.uploads)return "disabled"
      if(g.a>=this.limits.classA)return "operation-budget"
      const count=minute===a.minute?a.count:0
      if(count>=this.limits.perMinute)return "rate-limit"
      if(await this.store.commit([
        {id:gid,version:gs.version,state:{...g,a:g.a+1}},
        {id:aid,version:as.version,state:{...a,minute,count:count+1}},
        {id:fid,version:fs.version,state:{...f,status:"deleting"}},
      ]))return "admitted"
    }
    throw new BackendError(503,"Deletion contention")
  }
  async stop(all:boolean){
    const id=this.key("global")
    for(let i=0;i<5;i++){
      const gs=await this.store.get(id)
      if(!gs)throw new BackendError(503,"Combined ledger not initialized")
      const g=globalState(gs.state),next={...g,uploads:false,reads:all?false:g.reads}
      if(g.uploads===next.uploads&&g.reads===next.reads)return
      if(await this.store.commit([{id,version:gs.version,state:next}]))return
    }
    throw new BackendError(503,"Shutdown contention")
  }
  async inspect(owners:string[],files:string[]){
    const [gs,...rest]=await Promise.all([this.store.get(this.key("global")),...owners.map(o=>this.store.get(this.key("account",o))),...files.map(f=>this.store.get(this.key("file",f)))])
    if(!gs)throw new BackendError(503,"Combined ledger not initialized")
    return {global:globalState(gs.state),accounts:rest.slice(0,owners.length).map(s=>s?accountState(s.state).used:0),
      files:rest.slice(owners.length).map(s=>s?fileState(s.state):null)}
  }
}
