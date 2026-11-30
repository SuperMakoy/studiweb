import "server-only"
import { BackendError } from "@/lib/server-firestore"
import type { LedgerStore } from "./persistent-reservations"

type Kind = "A" | "B"
type State = { schema: 1; period: string; a: number; b: number; uploads: boolean; reads: boolean; validUntil: number; healthy: boolean }
type Limits = { classA: number; classB: number; perMinute: number }
type Attempt = { owner: string; kind: Kind; period: string; minute: number }
const idOK = (s: string) => typeof s === "string" && /^[A-Za-z0-9_-]{1,24}$/.test(s)
const integer = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0
function obj(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new BackendError(503, "Invalid operation ledger")
  return v as Record<string, unknown>
}
function state(v: unknown): State {
  const x = obj(v)
  if (x.schema !== 1 || typeof x.period !== "string" || !integer(x.a) || !integer(x.b) ||
      typeof x.uploads !== "boolean" || typeof x.reads !== "boolean" || !integer(x.validUntil) || typeof x.healthy !== "boolean")
    throw new BackendError(503, "Invalid operation meter")
  return {schema:1, period:x.period, a:x.a, b:x.b, uploads:x.uploads, reads:x.reads, validUntil:x.validUntil, healthy:x.healthy}
}
function receipt(v: unknown): Attempt {
  const x = obj(v)
  if (x.schema !== 1 || typeof x.owner !== "string" || (x.kind !== "A" && x.kind !== "B") ||
      typeof x.period !== "string" || !integer(x.minute)) throw new BackendError(503, "Invalid operation receipt")
  return {owner:x.owner,kind:x.kind,period:x.period,minute:x.minute}
}

// Server-side metering primitive. An admitted attempt is charged in advance;
// a duplicate receipt NEVER authorizes another provider request. This is not
// wired to R2. A future gateway must combine upload reservation and metering
// atomically, and use verified billing periods and reconciliation.
export class PersistentOperationMeter {
  constructor(private store: LedgerStore, private scope: string, private limits: Limits, private period: string) {
    if (!idOK(scope) || !period || !Object.values(limits).every(n=>integer(n)&&n>0)) throw new Error("Invalid meter configuration")
  }
  private global() { return "meter-"+this.scope+"-global" }
  private rate(owner:string, minute:number) { return "meter-"+this.scope+"-rate-"+owner+"-"+minute }
  private receipt(id:string) { return "meter-"+this.scope+"-receipt-"+id }
  async initialize(validUntil:number, healthy=true) {
    if (!integer(validUntil)) throw new Error("Invalid meter expiry")
    const id=this.global()
    if (await this.store.get(id)) return
    await this.store.commit([{id,version:null,state:{schema:1,period:this.period,a:0,b:0,uploads:true,reads:true,validUntil,healthy}}])
  }
  async inspect() {
    const s=await this.store.get(this.global())
    if (!s) throw new BackendError(503,"Operation meter not initialized")
    return state(s.state)
  }
  // Only trusted server/admin code may call this. Monotonic stop: no public
  // action can enable operations or reset counters.
  async stop(kind:"uploads"|"all") {
    for(let i=0;i<5;i++) {
      const s=await this.store.get(this.global())
      if(!s) throw new BackendError(503,"Operation meter not initialized")
      const g=state(s.state)
      const next={...g,uploads:false,reads:kind==="all"?false:g.reads}
      if(next.uploads===g.uploads&&next.reads===g.reads) return
      if(await this.store.commit([{id:this.global(),version:s.version,state:next}])) return
    }
    throw new BackendError(503,"Shutdown contention")
  }
  async admit(owner:string,id:string,kind:Kind,period:string,now:number) {
    if(!idOK(owner)||!idOK(id)||(kind!=="A"&&kind!=="B")||!integer(now)) return {outcome:"invalid-input"}
    const minute=Math.floor(now/60000)
    const gid=this.global(), aid=this.rate(owner,minute), rid=this.receipt(id)
    for(let i=0;i<5;i++) {
      const [gs,rs,as]=await Promise.all([this.store.get(gid),this.store.get(rid),this.store.get(aid)])
      if(!gs) throw new BackendError(503,"Operation meter not initialized")
      const g=state(gs.state)
      if(rs) {
        const r=receipt(rs.state)
        return {outcome:r.owner===owner&&r.kind===kind&&r.period===period?"duplicate":"id-conflict"}
      }
      if(!g.healthy||now>g.validUntil||g.period!==period||period!==this.period) return {outcome:"meter-unverified"}
      if(kind==="A"&&!g.uploads||kind==="B"&&!g.reads) return {outcome:"disabled"}
      if(kind==="A"&&g.a>=this.limits.classA||kind==="B"&&g.b>=this.limits.classB) return {outcome:"operation-budget"}
      let count=0
      if(as) {
        const a=obj(as.state)
        if(a.schema!==1||a.owner!==owner||a.minute!==minute||!integer(a.count)) throw new BackendError(503,"Invalid rate record")
        count=a.count
      }
      if(count>=this.limits.perMinute) return {outcome:"rate-limit"}
      const next={...g,a:g.a+(kind==="A"?1:0),b:g.b+(kind==="B"?1:0)}
      if(await this.store.commit([
        {id:gid,version:gs.version,state:next},
        {id:aid,version:as?.version??null,state:{schema:1,owner,minute,count:count+1}},
        {id:rid,version:null,state:{schema:1,owner,kind,period,minute}},
      ])) return {outcome:"admitted"}
    }
    throw new BackendError(503,"Operation contention; retry same ID")
  }
}
