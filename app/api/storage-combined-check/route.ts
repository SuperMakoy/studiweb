import { NextResponse } from "next/server"
import { BackendError, studentBackend } from "@/lib/server-firestore"
import { CombinedStorageGate } from "@/lib/storage/combined-gate"
export const runtime="nodejs"
export const dynamic="force-dynamic"
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}})
const names=["global","account","a-budget","rate","replay","read","remove","mismatch","stop","expired"] as const
type Scenario=typeof names[number]
const admitted=(s:string)=>s==="admitted"||s==="duplicate"
export async function POST(request:Request){
  try{
    const backend=await studentBackend(request),body=await request.json()
    const s=body?.scenario as Scenario
    if(!names.includes(s))return reply({error:"Invalid diagnostic scenario"},400)
    const day=new Date().toISOString().slice(0,10),now=Date.parse(day+"T00:01:00Z")
    const limits={fileBytes:50,accountBytes:s==="account"?50:100,globalBytes:s==="global"?50:150,
      classA:s==="a-budget"?1:10,classB:s==="read"?1:10,perMinute:s==="rate"?1:10}
    const gate=new CombinedStorageGate(backend.quotaDiagnosticStore(day),s,limits,day)
    await gate.initialize(s==="expired"?now-1:now+120000)
    const up=(owner:string,file:string,id:string,bytes=50,at=now)=>gate.admit(owner,file,id,"upload",bytes,at,day)
    const read=(owner:string,file:string,id:string)=>gate.admit(owner,file,id,"read",0,now,day)
    let outcomes:string[]=[],pass=false,used=0,a=0,b=0
    if(s==="global"||s==="account"||s==="a-budget"||s==="rate"){
      const same=s==="account"||s==="rate"
      outcomes=await Promise.all([up("one","first","first"),up(same?"one":"two","second","second")])
      const expected=s==="global"?"global-quota":s==="account"?"account-quota":s==="rate"?"rate-limit":"operation-budget"
      pass=outcomes.filter(admitted).length===1&&outcomes.filter(x=>x===expected).length===1
      used=50;a=1
    }else if(s==="replay"){
      outcomes=[await up("one","first","first"),await up("one","first","first"),await up("one","second","first"),await up("one","first","new-id")]
      pass=admitted(outcomes[0])&&outcomes[1]==="duplicate"&&outcomes[2]==="id-conflict"&&outcomes[3]==="file-exists"
      used=50;a=1
    }else if(s==="read"){
      const first=await up("one","first","first")
      const before=await gate.inspect(["one"],["first"])
      // A repeated daily run already has a committed file; do not claim a fresh pending-file test.
      const pending=before.files[0]?.status==="reserved"?await read("one","first","pending"):"not-run"
      const confirmed=await gate.confirm("one","first",50)
      const foreign=await read("two","first","foreign")
      const reads=await Promise.all([read("one","first","read1"),read("one","first","read2")])
      outcomes=[first,pending,confirmed,foreign,...reads]
      pass=admitted(first)&&(pending==="not-owned-file"||pending==="not-run")&&confirmed==="confirmed"&&foreign==="not-owned-file"&&reads.filter(admitted).length===1&&reads.filter(x=>x==="operation-budget").length===1
      used=50;a=1;b=1
    }else if(s==="remove"){
      const first=await up("one","first","first")
      const before=await gate.inspect(["one"],["first"])
      const uncertain=await gate.remove("one","first",false)
      const after=await gate.inspect(["one"],["first"])
      const foreign=await gate.remove("two","first",true)
      const removed=await gate.remove("one","first",true)
      const repeat=await gate.remove("one","first",true)
      const recreate=await up("one","first","new-id")
      outcomes=[first,uncertain,foreign,removed,repeat,recreate]
      pass=admitted(first)&&uncertain==="removal-unverified"&&before.global.used===after.global.used&&foreign==="not-owned-file"&&removed==="removed"&&repeat==="removed"&&recreate==="file-exists"
      a=1
    }else if(s==="mismatch"){
      outcomes=[await up("one","first","first"),await gate.confirm("one","first",51),await up("two","second","second")]
      pass=admitted(outcomes[0])&&outcomes[1]==="size-mismatch"&&outcomes[2]==="meter-unverified"
      used=50;a=1
    }else if(s==="stop"){
      const first=await up("one","first","first")
      const confirm=await gate.confirm("one","first",50)
      await gate.stop(false)
      const blocked=await up("two","second","second")
      const allowedRead=await read("one","first","read1")
      await gate.stop(true)
      const blockedRead=await read("one","first","read2")
      outcomes=[first,confirm,blocked,allowedRead,blockedRead]
      pass=admitted(first)&&confirm==="confirmed"&&blocked==="disabled"&&admitted(allowedRead)&&blockedRead==="disabled"
      used=50;a=1;b=1
    }else{
      outcomes=[await up("one","first","first")]
      pass=outcomes[0]==="meter-unverified"
    }
    const final=await gate.inspect(["one","two"],["first","second"])
    const fileTotal=final.files.reduce((sum,f)=>sum+(f&&f.status!=="removed"?f.bytes:0),0)
    pass=pass&&final.global.used===used&&final.global.a===a&&final.global.b===b&&
      final.accounts.reduce((x,y)=>x+y,0)===used&&fileTotal===used
    if(s==="mismatch")pass=pass&&!final.global.healthy
    if(s==="stop")pass=pass&&!final.global.uploads&&!final.global.reads
    return reply({scenario:s,pass,outcomes,bytes:final.global.used,classA:final.global.a,classB:final.global.b})
  }catch(e){
    if(e instanceof BackendError)return reply({error:e.message},e.status)
    return reply({error:"Combined diagnostic failed"},502)
  }
}
