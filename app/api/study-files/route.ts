import {NextResponse} from "next/server"
import {BackendError,studentBackend} from "@/lib/server-firestore"
import {uploadR2StudyFile,deleteR2StudyFile} from "@/lib/storage/live-files"
import {MAX_STUDY_BYTES} from "@/lib/storage/r2-files"
export const runtime="nodejs"
export const dynamic="force-dynamic"
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}})
function failure(e:unknown){return e instanceof BackendError?reply({error:e.message},e.status):reply({error:"Storage request failed"},502)}
export async function POST(request:Request){
  try{
    const backend=await studentBackend(request),store=backend.r2FileStore()
    if(Number(request.headers.get("content-length")||0)>MAX_STUDY_BYTES+10000)throw new BackendError(413,"File exceeds 3 MB")
    const file=(await request.formData()).get("file")
    if(!(file instanceof File)||file.size<1||file.size>MAX_STUDY_BYTES)throw new BackendError(400,"Select a file up to 3 MB")
    const saved=await uploadR2StudyFile(store,backend.uid,file.name,Buffer.from(await file.arrayBuffer()))
    await backend.saveR2FileMetadata(saved.id,saved.fileName,saved.fileType,saved.fileSize)
    return reply({...saved,storageProvider:"r2"})
  }catch(e){return failure(e)}
}
export async function GET(request:Request){
  try{
    const backend=await studentBackend(request),id=new URL(request.url).searchParams.get("id")||""
    backend.r2FileStore()
    if(!/^r2_[a-f0-9]{20}$/.test(id))throw new BackendError(400,"Invalid R2 ID")
    return reply(await backend.readOwnedFile(id))
  }catch(e){return failure(e)}
}
export async function DELETE(request:Request){
  try{
    const backend=await studentBackend(request),id=new URL(request.url).searchParams.get("id")||""
    await deleteR2StudyFile(backend.r2FileStore(),backend.uid,id)
    return reply({ok:true})
  }catch(e){return failure(e)}
}
