import "server-only"
import { createHash, createHmac } from "node:crypto"
import { request as httpsRequest } from "node:https"
import { BackendError } from "@/lib/server-firestore"

export const PROBE_TEXT = Buffer.from("STUDI R2 connection probe v1\n", "utf8")
const OBJECT_PATH = "/studi-testing-files/__studi_diagnostics/connection-v1.txt"
const hash = (v: string | Buffer) => createHash("sha256").update(v).digest("hex")
const hmac = (key: string | Buffer, value: string) => createHmac("sha256", key).update(value).digest()

export function probeConfig() {
  if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== "studi-adviser-demo" ||
      process.env.GCP_PROJECT_ID !== "studi-testing" || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== "studi-testing" ||
      process.env.STUDI_R2_PROBE_ENABLED !== "true") throw new BackendError(503,"R2 probe disabled")
  const account = process.env.R2_ACCOUNT_ID?.trim() || ""
  const access = process.env.R2_ACCESS_KEY_ID?.trim() || ""
  const secret = process.env.R2_SECRET_ACCESS_KEY?.trim() || ""
  if (!/^[a-f0-9]{32}$/i.test(account) || !/^[a-z0-9]{32}$/i.test(access) || !/^[a-f0-9]{64}$/i.test(secret))
    throw new BackendError(503,"R2 credentials missing or invalid format")
  return { host: account+".r2.cloudflarestorage.com",access,secret }
}

// Fixed diagnostic object, signed on the server. No browser URLs, arbitrary
// object names, retries, redirects, multipart, or generic storage API.
// A caller must obtain fresh atomic admission BEFORE calling either operation.
export async function probeObject(method:"PUT"|"GET",config:ReturnType<typeof probeConfig>){
  const payload=method==="PUT"?PROBE_TEXT:Buffer.alloc(0)
  const date=new Date().toISOString().replace(/[-:]/g,"").replace(/\.[0-9]+Z$/,"Z")
  const day=date.slice(0,8),scope=day+"/auto/s3/aws4_request"
  const headers:Record<string,string>={host:config.host,"x-amz-content-sha256":hash(payload),"x-amz-date":date}
  if(method==="PUT"){
    headers["content-length"]=String(payload.length)
    headers["content-type"]="text/plain"
    headers["if-none-match"]="*"
  }
  const keys=Object.keys(headers).sort(),signed=keys.join(";")
  const canonical=[method,OBJECT_PATH,"",keys.map(k=>k+":"+headers[k]+"\n").join(""),signed,hash(payload)].join("\n")
  const signing=hmac(hmac(hmac(hmac("AWS4"+config.secret,day),"auto"),"s3"),"aws4_request")
  const sig=createHmac("sha256",signing).update(["AWS4-HMAC-SHA256",date,scope,hash(canonical)].join("\n")).digest("hex")
  headers.authorization="AWS4-HMAC-SHA256 Credential="+config.access+"/"+scope+", SignedHeaders="+signed+", Signature="+sig
  // One explicit HTTPS request, no library automatic retry or redirect.
  return new Promise<Buffer>((resolve,reject)=>{
    const fail=(message:string)=>reject(new BackendError(502,message))
    const req=httpsRequest({hostname:config.host,path:OBJECT_PATH,method,headers,agent:false},res=>{
      const status=res.statusCode||0
      if(status!==200){res.destroy();fail("R2 "+method+" returned HTTP "+status);return}
      const chunks:Buffer[]=[]
      let length=0
      res.on("data",(chunk:Buffer)=>{
        length+=chunk.length
        if(length>1024){res.destroy();fail("Unexpected R2 response size");return}
        chunks.push(chunk)
      })
      res.on("end",()=>resolve(Buffer.concat(chunks)))
      res.on("error",()=>fail("R2 response interrupted"))
      res.on("aborted",()=>fail("R2 response interrupted"))
    })
    const timer=setTimeout(()=>req.destroy(new Error("timeout")),10000)
    req.on("close",()=>clearTimeout(timer))
    req.on("error",()=>fail("R2 connection failed or timed out; outcome may be uncertain"))
    req.end(method==="PUT"?payload:undefined)
  })
}
