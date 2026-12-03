import { NextResponse } from "next/server"
import { cpus } from "node:os"
import { readFileSync } from "node:fs"
import { BackendError, studentBackend } from "@/lib/server-firestore"
import { LABELS, modelConfig } from "@/lib/classifier/model-package"
import { classifyQuestions } from "@/lib/classifier/service"
export const runtime="nodejs"
export const dynamic="force-dynamic"
export const maxDuration=90
const LIMIT=10
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}})
const questions=[
  "What is the primary function of a database management system?",
  "Why does database normalization reduce data redundancy?",
  "Which SQL query would you use to retrieve unique student names?",
  "Compare the advantages and disadvantages of relational and non-relational databases."
] as const
export async function POST(request:Request){
  try{
    modelConfig()
    const backend=await studentBackend(request)
    const store=backend.classifierProbeStore()
    // Fixed ledger, never reset by a redeploy, model change or date boundary.
    const record=await store.get("attempts")
    const state=record?.state as {count?:unknown,last?:unknown}|undefined
    const count=record?state?.count:0, last=record?state?.last:0
    if(typeof count!=="number"||!Number.isSafeInteger(count)||count<0||
       typeof last!=="number"||!Number.isSafeInteger(last)||last<0)
      throw new BackendError(503,"Classifier pilot ledger invalid")
    const now=Date.now()
    if(count>=LIMIT)throw new BackendError(429,"Classifier pilot attempt limit reached")
    if(now-last<60000)throw new BackendError(429,"Classifier pilot is rate limited")
    // Atomic admission BEFORE any model retrieval/inference; failures count.
    if(!await store.commit([{id:"attempts",state:{count:count+1,last:now},version:record?.version??null}]))
      throw new BackendError(409,"Classifier pilot admission conflict")
    const result=await classifyQuestions(questions,true)
    // Report only relevant CPU capability flags, never environment variables or identifiers.
    let cpuFlags:string[]|null=null
    try{
      const line=readFileSync("/proc/cpuinfo","utf8").match(/^flags\s*:\s*(.*)$/m)?.[1]
      if(line)cpuFlags=line.split(/\s+/).filter(x=>["avx","avx2","avx512f","avx512bw","avx512_vnni","avx_vnni","avx_vnni_int8","amx_int8"].includes(x))
    }catch{/* Optional diagnostic, not required for inference */}
    const hardware={cpuModel:cpus()[0]?.model??"unknown",arch:process.arch,nodeVersion:process.version,cpuFlags}
    const rows=result.predictions.map((p,i)=>({...p,question:questions[i],expected:LABELS[i],match:p.label===LABELS[i]}))
    return reply({...result,hardware,predictions:rows,pass:rows.every(r=>r.match),remainingAttempts:LIMIT-count-1})
  }catch(e){
    if(e instanceof BackendError)return reply({error:e.message},e.status)
    console.error("[STUDI classifier] Probe failed:",e instanceof Error?e.name:"unknown")
    return reply({error:"Classifier probe failed; inspect runtime logs before retrying"},502)
  }
}
