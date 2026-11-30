import { NextResponse } from "next/server"
import { createHash, timingSafeEqual } from "node:crypto"
import { BackendError } from "@/lib/server-firestore"
import { readAccountUsage } from "@/lib/storage/r2-usage-monitor"
export const runtime="nodejs"
export const dynamic="force-dynamic"
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}})
const hash=(s:string)=>createHash("sha256").update(s).digest()
export async function POST(request:Request){
  try{
    if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="studi-adviser-demo"||
      process.env.GCP_PROJECT_ID!=="studi-testing"||process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!=="studi-testing")
      return reply({error:"Admin dashboard unavailable"},404)
    const code=process.env.STUDI_ADMIN_CODE
    if(!code||code.length<16||code.length>256)return reply({error:"Admin access code not configured"},503)
    const header=request.headers.get("authorization")||""
    const supplied=header.startsWith("Bearer ")?header.slice(7):""
    if(!supplied||supplied.length>256||!timingSafeEqual(hash(supplied),hash(code)))return reply({error:"Incorrect access code"},401)
    return reply(await readAccountUsage())
  }catch(e){
    if(e instanceof BackendError)return reply({error:e.message,authorized:true},e.status)
    return reply({error:"Cloudflare analytics unavailable",authorized:true},502)
  }
}
