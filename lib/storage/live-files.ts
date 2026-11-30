import "server-only"
import {randomBytes} from "node:crypto"
import {BackendError} from "@/lib/server-firestore"
import type {LedgerStore} from "./persistent-reservations"
import {CombinedStorageGate} from "./combined-gate"
import {liveConfig,objectRequest,hash,MAX_STUDY_BYTES} from "./r2-files"
import {readAccountUsage} from "./r2-usage-monitor"
const LIMITS={fileBytes:MAX_STUDY_BYTES,accountBytes:20_000_000,globalBytes:100_000_000,classA:500,classB:2000,perMinute:15}
const PERIOD="pilot-v1"
const ownerId=(uid:string)=>hash(uid).slice(0,24)
const attempt=()=>randomBytes(12).toString("hex")
const gateFor=(store:LedgerStore)=>new CombinedStorageGate(store,"live-files",LIMITS,PERIOD)
async function checkUsage(){
  const r=await readAccountUsage()
  if(r.warning||r.conservative.classA>=750000||r.conservative.classB>=7500000||r.conservative.storageBytes>=7500000000)
    throw new BackendError(503,"Cloudflare usage near safety ceiling; storage paused")
}
const types:Record<string,string>={".txt":"text/plain",".pdf":"application/pdf",".docx":"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}
function denied(outcome:string):never{
  throw new BackendError(outcome==="not-owned-file"?404:outcome==="invalid-input"?400:outcome==="rate-limit"?429:409,"Storage request blocked: "+outcome)
}
export async function uploadR2StudyFile(store:LedgerStore,uid:string,name:string,bytes:Buffer){
  const config=liveConfig()
  if(!name||name.length>200||/[\x00-\x1f\x7f]/.test(name)||bytes.length<1||bytes.length>MAX_STUDY_BYTES)throw new BackendError(400,"File must be 1 byte to 3 MB")
  const ext=name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0]||"",mime=types[ext]
  if(!mime)throw new BackendError(415,"Only TXT, DOCX and PDF files are supported")
  if(ext===".pdf"&&bytes.subarray(0,5).toString()!=="%PDF-"||ext===".docx"&&bytes.subarray(0,2).toString()!=="PK"||ext===".txt"&&bytes.includes(0))
    throw new BackendError(415,"Invalid file contents")
  const owner=ownerId(uid),id="r2_"+randomBytes(10).toString("hex"),gate=gateFor(store)
  await checkUsage()
  await gate.initialize(Date.now()+7*86400000)
  const decision=await gate.admit(owner,id,attempt(),"upload",bytes.length,Date.now(),PERIOD,{name,mime,sha256:hash(bytes)})
  if(decision!=="admitted")denied(decision)
  await objectRequest("PUT",owner,id,config,bytes,mime)
  if(await gate.confirm(owner,id,bytes.length)!=="confirmed")throw new BackendError(503,"Upload confirmation failed; reservation retained")
  return {id,fileName:name,fileType:mime,fileSize:bytes.length}
}
export async function readR2StudyFile(store:LedgerStore,uid:string,id:string){
  const config=liveConfig(),owner=ownerId(uid),gate=gateFor(store)
  if(!/^r2_[a-f0-9]{20}$/.test(id))throw new BackendError(400,"Invalid file ID")
  const f=(await gate.inspect([owner],[id])).files[0]
  if(!f||f.owner!==owner||f.status!=="committed")denied("not-owned-file")
  if(typeof f.name!=="string"||typeof f.mime!=="string"||!f.sha256||f.bytes>MAX_STUDY_BYTES)throw new BackendError(503,"Invalid stored metadata")
  await checkUsage()
  const decision=await gate.admit(owner,id,attempt(),"read",0,Date.now(),PERIOD)
  if(decision!=="admitted")denied(decision)
  const data=await objectRequest("GET",owner,id,config)
  if(data.length!==f.bytes||hash(data)!==f.sha256){await gate.stop(true);throw new BackendError(502,"File integrity check failed; storage paused")}
  return {fileData:data.toString("base64"),fileType:f.mime,fileName:f.name}
}
export async function deleteR2StudyFile(store:LedgerStore,uid:string,id:string){
  const config=liveConfig(),owner=ownerId(uid),gate=gateFor(store)
  if(!/^r2_[a-f0-9]{20}$/.test(id))throw new BackendError(400,"Invalid file ID")
  const decision=await gate.beginDelete(owner,id,Date.now(),PERIOD)
  if(decision==="removed")return
  if(decision!=="admitted")denied(decision)
  await objectRequest("DELETE",owner,id,config)
  if(await gate.remove(owner,id,true)!=="removed")throw new BackendError(503,"Deletion confirmation failed; reservation retained")
}
