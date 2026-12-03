import {NextResponse} from "next/server"
import {BackendError,readAdminAlignment} from "@/lib/server-firestore"
export const runtime="nodejs"
export const dynamic="force-dynamic"
export const maxDuration=60
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}})
export async function POST(request:Request){
 try{return reply(await readAdminAlignment(request))}
 catch(e){
  if(e instanceof BackendError)return reply({error:e.message},e.status)
  return reply({error:"Alignment analytics unavailable"},502)
 }
}
