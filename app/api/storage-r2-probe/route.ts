import { NextResponse } from "next/server"
import { BackendError, studentBackend } from "@/lib/server-firestore"
import { CombinedStorageGate } from "@/lib/storage/combined-gate"
import { probeConfig, probeObject, PROBE_TEXT } from "@/lib/storage/r2-probe"
export const runtime="nodejs"
export const dynamic="force-dynamic"
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}})
const period="one-time-probe-v1"
const owner="probe-admin",file="connection-v1"
export async function POST(request:Request){
  try {
    const backend=await studentBackend(request)
    const body=await request.json()
    const eligible=process.env.VERCEL_GIT_COMMIT_REF==="studi-adviser-demo"&&
      !!process.env.STUDI_R2_PROBE_UID&&backend.uid===process.env.STUDI_R2_PROBE_UID
    if(body?.action==="status"){
      return reply({eligible,enabled:eligible&&process.env.STUDI_R2_PROBE_ENABLED==="true",bytes:PROBE_TEXT.length})
    }
    if(body?.action!=="run")return reply({error:"Invalid action"},400)
    if(!eligible)return reply({error:"Only the designated testing administrator may run the probe"},403)
    const config=probeConfig()
    const store=backend.r2ProbeStore()
    const gate=new CombinedStorageGate(store,"live-probe",{fileBytes:PROBE_TEXT.length,accountBytes:PROBE_TEXT.length,
      globalBytes:PROBE_TEXT.length,classA:1,classB:1,perMinute:2},period)
    // A permanent one-time ledger: never reset on a new day or deployment.
    // No account-wide billing claims: the only allowance is one tiny fixed probe.
    await gate.initialize(Date.now()+15*60*1000)
    const put=await gate.admit(owner,file,"put-v1","upload",PROBE_TEXT.length,Date.now(),period)
    if(put!=="admitted")return reply({error:"Probe upload not authorized: "+put+". Do not reset counters or retry with a new ID.",outcome:put},409)
    await probeObject("PUT",config)
    if(await gate.confirm(owner,file,PROBE_TEXT.length)!=="confirmed")throw new BackendError(503,"Probe confirmation failed")
    const get=await gate.admit(owner,file,"get-v1","read",0,Date.now(),period)
    if(get!=="admitted")return reply({error:"Probe read not authorized: "+get},409)
    const actual=await probeObject("GET",config)
    if(!actual.equals(PROBE_TEXT)){
      await gate.stop(true)
      throw new BackendError(502,"Probe contents did not match; storage stopped")
    }
    await gate.stop(true)
    const final=await gate.inspect([owner],[file])
    const pass=final.global.used===PROBE_TEXT.length&&final.global.a===1&&final.global.b===1&&
      !final.global.uploads&&!final.global.reads&&final.accounts[0]===PROBE_TEXT.length&&final.files[0]?.status==="committed"
    return reply({pass,bytes:final.global.used,classA:final.global.a,classB:final.global.b,stopped:!final.global.uploads&&!final.global.reads})
  }catch(e){
    if(e instanceof BackendError)return reply({error:e.message},e.status)
    return reply({error:"Probe interrupted; do not reset counters. Inspect the bucket and ledger before any further operation."},502)
  }
}
