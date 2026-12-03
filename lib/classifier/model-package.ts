import "server-only"
import { createHash, createHmac } from "node:crypto"
import JSZip from "jszip"
import { BackendError } from "@/lib/server-firestore"
import { readAccountUsage } from "@/lib/storage/r2-usage-monitor"

export const LABELS = ["Remembering", "Understanding", "Applying", "Analyzing"] as const
const MAX_ARCHIVE = 50_000_000
const MAX_MODEL = 80_000_000
const sha256 = (v: Buffer | string) => createHash("sha256").update(v).digest("hex")
const hmac = (k: Buffer | string, v: string) => createHmac("sha256", k).update(v).digest()
const bad = () => new BackendError(503, "Classifier package configuration or integrity check failed")

export function modelConfig() {
  if (process.env.VERCEL_ENV !== "preview" ||
      process.env.VERCEL_GIT_COMMIT_REF !== "studi-adviser-demo" ||
      process.env.GCP_PROJECT_ID !== "studi-testing" ||
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== "studi-testing") throw bad()
  const get = (k: string) => process.env[k]?.trim() || ""
  const account = get("R2_ACCOUNT_ID")
  const endpoint = get("STUDI_CLASSIFIER_R2_ENDPOINT")
  const bucket = get("STUDI_CLASSIFIER_R2_BUCKET")
  const version = get("STUDI_CLASSIFIER_VERSION")
  const key = get("STUDI_CLASSIFIER_OBJECT_KEY")
  const archiveHash = get("STUDI_CLASSIFIER_ARCHIVE_SHA256").toLowerCase()
  const modelHash = get("STUDI_CLASSIFIER_SHA256").toLowerCase()
  const access = get("STUDI_CLASSIFIER_R2_ACCESS_KEY_ID")
  const secret = get("STUDI_CLASSIFIER_R2_SECRET_ACCESS_KEY")
  if (!/^[a-f0-9]{32}$/i.test(account) ||
      endpoint !== "https://" + account + ".r2.cloudflarestorage.com" ||
      bucket !== "studi-classifier-models" ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(version) ||
      !key.startsWith(version + "/") ||
      !/^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+\.zip$/.test(key) ||
      !/^[a-f0-9]{64}$/.test(archiveHash) || !/^[a-f0-9]{64}$/.test(modelHash) ||
      !/^[a-z0-9]{32}$/i.test(access) || !/^[a-f0-9]{64}$/i.test(secret)) throw bad()
  return { endpoint, bucket, version, key, archiveHash, modelHash, access, secret }
}

export async function loadModelPackage(config: ReturnType<typeof modelConfig>) {
  // Callers must reserve an attempt in the shared pilot ledger first.
  const usage = await readAccountUsage()
  if (usage.warning || usage.conservative.classA >= 750000 ||
      usage.conservative.classB >= 7500000 || usage.conservative.storageBytes >= 7500000000)
    throw new BackendError(503, "Classifier storage paused by account usage guard")
  const path = "/" + config.bucket + "/" + config.key
  const host = new URL(config.endpoint).host
  const date = new Date().toISOString().replace(/[-:]/g, "").replace(/\.[0-9]+Z$/, "Z")
  const day = date.slice(0, 8), scope = day + "/auto/s3/aws4_request"
  const payloadHash = sha256("")
  const headers: Record<string,string> = { host, "x-amz-content-sha256": payloadHash, "x-amz-date": date }
  const keys = Object.keys(headers).sort(), signed = keys.join(";")
  const canonical = ["GET",path,"",keys.map(k=>k+":"+headers[k]+"\n").join(""),signed,payloadHash].join("\n")
  const signing = hmac(hmac(hmac(hmac("AWS4"+config.secret,day),"auto"),"s3"),"aws4_request")
  const signature = createHmac("sha256", signing).update(["AWS4-HMAC-SHA256",date,scope,sha256(canonical)].join("\n")).digest("hex")
  headers.authorization = "AWS4-HMAC-SHA256 Credential="+config.access+"/"+scope+", SignedHeaders="+signed+", Signature="+signature
  // Exactly one request, no retries or redirects; bound size before decompression.
  const response = await fetch(config.endpoint + path, { headers, cache:"no-store", redirect:"error", signal:AbortSignal.timeout(25000) })
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw new BackendError(502,"Classifier R2 GET failed (HTTP "+response.status+")")
  }
  const size = Number(response.headers.get("content-length"))
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_ARCHIVE) {
    await response.body.cancel(); throw bad()
  }
  const archive = Buffer.alloc(size)
  const reader = response.body.getReader()
  let offset = 0
  try {
    while (true) {
      const {done,value} = await reader.read()
      if (done) break
      if (offset + value.length > size) throw bad()
      archive.set(value,offset); offset += value.length
    }
  } finally { await reader.cancel().catch(()=>{}) }
  if (offset !== size || sha256(archive) !== config.archiveHash) throw bad()
  // Only unzip a complete, authenticated, operator-pinned archive.
  const zip = await JSZip.loadAsync(archive)
  const allowed = new Set(["model_quantized.onnx","config.json","tokenizer.json","tokenizer_config.json","studi_metadata.json","benchmark_results.csv","per_class_results.csv"])
  if (Object.keys(zip.files).some(k=>!allowed.has(k)||zip.files[k].dir)) throw bad()
  async function entry(name:string,limit:number) {
    const file = zip.file(name)
    if (!file) throw bad()
    const bytes = await file.async("nodebuffer")
    if (bytes.length < 1 || bytes.length > limit) throw bad()
    return bytes
  }
  const json = async (name:string,limit:number) => JSON.parse((await entry(name,limit)).toString("utf8"))
  const metadata = await json("studi_metadata.json",16384)
  const model = await entry("model_quantized.onnx",MAX_MODEL)
  if (metadata.format !== "ONNX" || metadata.architecture !== "DistilBERT" ||
      metadata.max_length !== 128 || metadata.max_tested_batch_size < 20 ||
      JSON.stringify(metadata.labels) !== JSON.stringify(LABELS) ||
      metadata.optimized_model_sha256 !== config.modelHash ||
      metadata.model_size_bytes !== model.length || sha256(model) !== config.modelHash) throw bad()
  const modelJson = await json("config.json",65536)
  if (modelJson.model_type !== "distilbert" ||
      LABELS.some((label,i)=>modelJson.id2label?.[String(i)]!==label)) throw bad()
  const tokenizerJson = await json("tokenizer.json",2_000_000)
  const tokenizerConfig = await json("tokenizer_config.json",65536)
  const vocab = tokenizerJson.model?.vocab
  const cls = vocab?.[tokenizerConfig.cls_token], sep = vocab?.[tokenizerConfig.sep_token], pad = vocab?.[tokenizerConfig.pad_token]
  if (![cls,sep,pad].every(x=>Number.isSafeInteger(x)&&x>=0&&x<modelJson.vocab_size) ||
      new Set([cls,sep,pad]).size!==3 || modelJson.pad_token_id!==pad ||
      tokenizerConfig.truncation_side!=="right") throw bad()
  return {model,tokenizerJson,tokenizerConfig,cls:cls as number,sep:sep as number,pad:pad as number}
}
