import { NextResponse } from "next/server"
import { BackendError,studentBackend } from "@/lib/server-firestore"
import { readAccountUsage } from "@/lib/storage/r2-usage-monitor"
export const runtime="nodejs"
export const dynamic="force-dynamic"
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}})
export async function POST(request:Request){
  try{
    const backend=await studentBackend(request)
    if(process.env.VERCEL_GIT_COMMIT_REF!=="studi-adviser-demo"||!process.env.STUDI_R2_PROBE_UID||backend.uid!==process.env.STUDI_R2_PROBE_UID)
      return reply({error:"Only the designated testing administrator may view R2 analytics"},403)
    return reply(await readAccountUsage())
  }catch(e){
    if(e instanceof BackendError)return reply({error:e.message},e.status)
    return reply({error:"Cloudflare analytics unavailable"},502)
  }
}
