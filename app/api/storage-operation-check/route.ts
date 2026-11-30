import { NextResponse } from "next/server"
import { BackendError, studentBackend } from "@/lib/server-firestore"
import { PersistentOperationMeter } from "@/lib/storage/persistent-operations"

export const runtime="nodejs"
export const dynamic="force-dynamic"
const response=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}})
const names=["class-a","class-b","rate","replay","switches","expired","unhealthy","period"] as const
type Name=typeof names[number]
const admitted=(s:string)=>s==="admitted"||s==="duplicate"
export async function POST(request:Request) {
  try {
    const backend=await studentBackend(request)
    const body=await request.json()
    const scenario=body?.scenario as Name
    if(!names.includes(scenario)) return response({error:"Invalid diagnostic scenario"},400)
    // Fixed synthetic cases in the user's existing bounded daily namespace.
    // The caller cannot choose the limits, time, owners, IDs or live switches.
    const day=new Date().toISOString().slice(0,10)
    const now=Date.parse(day+"T00:00:00Z")+60000
    const limits={classA:scenario==="class-a"?1:10,classB:scenario==="class-b"?1:10,perMinute:scenario==="rate"?1:10}
    const meter=new PersistentOperationMeter(backend.quotaDiagnosticStore(day),scenario,limits,day)
    await meter.initialize(scenario==="expired"?now-1:now+120000,scenario!=="unhealthy")
    const a=(owner:string,id:string,kind:"A"|"B",at=now,period=day)=>meter.admit(owner,id,kind,period,at).then(r=>r.outcome)
    let outcomes:string[]=[]
    let pass=false
    let expectedA=0, expectedB=0
    if(scenario==="class-a"||scenario==="class-b") {
      const kind=scenario==="class-a"?"A":"B"
      outcomes=await Promise.all([a("one","first",kind),a("two","second",kind)])
      pass=outcomes.filter(admitted).length===1&&outcomes.filter(x=>x==="operation-budget").length===1
      if(kind==="A") expectedA=1; else expectedB=1
    } else if(scenario==="rate") {
      const pair=await Promise.all([a("one","first","A"),a("one","second","A")])
      const next=await a("one","next","A",now+60000)
      outcomes=[...pair,next]
      pass=pair.filter(admitted).length===1&&pair.filter(x=>x==="rate-limit").length===1&&admitted(next)
      expectedA=2
    } else if(scenario==="replay") {
      outcomes=[await a("one","first","A"),await a("one","first","A"),await a("two","first","A"),await a("one","first","B")]
      pass=admitted(outcomes[0])&&outcomes[1]==="duplicate"&&outcomes[2]==="id-conflict"&&outcomes[3]==="id-conflict"
      expectedA=1
    } else if(scenario==="switches") {
      const first=await a("one","first","A")
      await meter.stop("uploads")
      const blocked=await a("one","blocked","A")
      const read=await a("one","read","B")
      await meter.stop("all")
      const blockedRead=await a("one","read-blocked","B")
      const replay=await a("one","first","A")
      outcomes=[first,blocked,read,blockedRead,replay]
      pass=admitted(first)&&blocked==="disabled"&&admitted(read)&&blockedRead==="disabled"&&replay==="duplicate"
      expectedA=1; expectedB=1
    } else {
      outcomes=[await a("one","first","A",now,scenario==="period"?"unverified-period":day),
        await a("one","second","B",now,scenario==="period"?"unverified-period":day)]
      pass=outcomes.every(x=>x==="meter-unverified")
    }
    const final=await meter.inspect()
    pass=pass&&final.a===expectedA&&final.b===expectedB
    if(scenario==="switches") pass=pass&&!final.uploads&&!final.reads
    return response({scenario,pass,outcomes,classA:final.a,classB:final.b})
  } catch(error) {
    if(error instanceof BackendError) return response({error:error.message},error.status)
    return response({error:"Operation diagnostic failed"},502)
  }
}
