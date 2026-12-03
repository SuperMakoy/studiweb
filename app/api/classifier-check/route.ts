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
// Fixed stratified validation sample from the verified Cell 23 reference (seed 42).
const questions=[
  "Identify FIVE (5) conditions that one needs to meet in order to be an independent director in Malaysian public listed company (PLC).",
  "Identify ordinal positions",
  "The structural view of language has several components. List FIVE (5) components.",
  "How many loop statement available in c++?",
  "Define the Demographic characteristics.",
  "Outline FIVE (5) functional requirements of a floor.",
  "Provide a real life example on conflict of interest situation.",
  "Explain the communicative property.",
  "Explain how the ionic, metallic, covalent, and mixed states solids are formed. Give an example of each solid and compare the electrical conductivity of the four types of solid.",
  "Due to saturated domestic markets, large firms were looking for foreign countries for new customers. Explain why China has been choose as a new market.",
  "Derive a kinetic model from experimental data.",
  "Determine which sub-stage that the deal is currently in for the following cases.",
  "Suggest how multimedia applications may be used for each of the scenarios below. (i) IT Avenue will be organising a road show at various shopping malls to promote a new model of mobile phone from Nokia.",
  "How to Construct the Optimal Maintenance Problem",
  "Jason spends all his income on meat and bread. Assume bread as a giffen good, draw Jason's price consumption curve and demand curve for bread when the price of bread falls. Support your answer with explanation for 3 consumption bundles.",
  "Investigate (pointwise) convergence and absolute convergence of the given series of functions",
  "Microbiota-based models may be an alternative method to facilitate the use of data on the gut microbiota in certain diseases. For example, NextSeq 550 and NextSeq 550DX platforms have been used to detect gut microbiota in non communicable diseases. Compare and contrast both platforms with regards to their regulatory status, key applications and array scanning.",
  "Analyze the movements and sounds of a frog.",
  "Examine what helps to make a good Olympics? Think about money, schedules, sports and people.",
  "Distinguish between 'differential foundation settlement' and 'uniform foundation settlement'."
] as const
const expected=questions.map((_,i)=>LABELS[Math.floor(i/5)])
const referenceLabels=expected.map((label,i)=>i===14?LABELS[1]:label)
export async function POST(request:Request){
  try{
    const config=modelConfig()
    const backend=await studentBackend(request)
    const store=backend.classifierProbeStore()
    // Wrong package must not consume an attempt.
    if(config.version!=="v2a-uint8"||config.modelHash!=="cedb9e3c20c50bec4b97855af5f8e9baa138c17ca7e2cb9c3bb55790a5215b61"||config.archiveHash!=="b154377014491dc227468ba451e4d70cc597b45ae414eb31c83eabd2d6ba1786")
      throw new BackendError(503,"Configure the verified v2a-uint8 package before running this check")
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
    const rows=result.predictions.map((p,i)=>({...p,question:questions[i],expected:expected[i],match:p.label===expected[i],colabLabel:referenceLabels[i],parityMatch:p.label===referenceLabels[i]}))
    const accuracyMatches=rows.filter(r=>r.match).length, parityMatches=rows.filter(r=>r.parityMatch).length
    return reply({...result,hardware,predictions:rows,accuracyMatches,parityMatches,sampleCount:questions.length,pass:parityMatches===questions.length,remainingAttempts:LIMIT-count-1})
  }catch(e){
    if(e instanceof BackendError)return reply({error:e.message},e.status)
    console.error("[STUDI classifier] Probe failed:",e instanceof Error?e.name:"unknown")
    return reply({error:"Classifier probe failed; inspect runtime logs before retrying"},502)
  }
}
