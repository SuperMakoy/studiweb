import "server-only"
import { BackendError } from "@/lib/server-firestore"
import { LABELS, modelConfig, loadModelPackage } from "./model-package"

async function initialize(config:ReturnType<typeof modelConfig>) {
  // Import before downloading so missing native binaries consume no R2 GET.
  const ort = await import("onnxruntime-node").catch(()=>{throw new BackendError(503,"ONNX native runtime unavailable")})
  const {Tokenizer} = await import("@huggingface/tokenizers")
  const pack = await loadModelPackage(config)
  const tokenizer = new Tokenizer(pack.tokenizerJson,pack.tokenizerConfig)
  const session = await ort.InferenceSession.create(new Uint8Array(pack.model.buffer,pack.model.byteOffset,pack.model.byteLength),{
    executionProviders:["cpu"], intraOpNumThreads:1, interOpNumThreads:1, graphOptimizationLevel:"all"
  }).catch(()=>{throw new BackendError(502,"ONNX CPU session initialization failed")})
  if (session.inputNames.length!==2 || !session.inputNames.includes("input_ids") ||
      !session.inputNames.includes("attention_mask") || !session.outputNames.includes("logits")) {
    await session.release(); throw new BackendError(503,"Unsupported classifier tensor contract")
  }
  return {ort,session,tokenizer,cls:pack.cls,sep:pack.sep,pad:pack.pad,version:config.version,modelHash:config.modelHash}
}
let cached: ReturnType<typeof initialize> | undefined
let busy = false
// The caller must authenticate and reserve a bounded attempt before calling.
// One session per warm process; no hidden fallback model or automatic retries.
export async function classifyQuestions(questions:readonly string[], diagnostic=false) {
  const config = modelConfig()
  if (!Array.isArray(questions)||questions.length<1||questions.length>20||
      questions.some(q=>typeof q!=="string"||!q.trim()||q.length>4000))
    throw new BackendError(400,"Classifier requires 1–20 nonempty question stems up to 4000 characters")
  if (busy) throw new BackendError(429,"Classifier busy")
  busy = true
  const start = performance.now()
  const warm = !!cached
  try {
    if (!cached) cached = initialize(config)
    let runtime: Awaited<ReturnType<typeof initialize>>
    try { runtime = await cached } catch(e){cached=undefined;throw e}
    if(runtime.version!==config.version||runtime.modelHash!==config.modelHash)
      throw new BackendError(503,"Classifier version changed; redeploy required")
    const {ort,session,tokenizer,cls,sep,pad}=runtime
    const rows = questions.map(q=>{
      const ids = Array.from(tokenizer.encode(q).ids)
      if(ids[0]!==cls)ids.unshift(cls)
      if(ids[ids.length-1]!==sep)ids.push(sep)
      if(ids.length>128)return [...ids.slice(0,127),sep]
      return ids
    })
    const width = Math.max(...rows.map(row=>row.length))
    const ids = new BigInt64Array(rows.length*width), mask = new BigInt64Array(rows.length*width)
    for(let i=0;i<rows.length;i++)for(let j=0;j<width;j++){
      ids[i*width+j]=BigInt(rows[i][j]??pad)
      mask[i*width+j]=j<rows[i].length?1n:0n
    }
    const ready=performance.now()
    const feeds={input_ids:new ort.Tensor("int64",ids,[rows.length,width]),attention_mask:new ort.Tensor("int64",mask,[rows.length,width])}
    const output=await session.run(feeds)
    const logits=output.logits
    if(!logits||logits.dims.length!==2||logits.dims[0]!==rows.length||logits.dims[1]!==LABELS.length||!(logits.data instanceof Float32Array))
      throw new BackendError(502,"Unexpected classifier output")
    const predictions=rows.map((_,i)=>{
      const values=Array.from(logits.data.slice(i*4,i*4+4) as Float32Array)
      if(values.some(v=>!Number.isFinite(v)))throw new BackendError(502,"Nonfinite classifier logits")
      const max=Math.max(...values), best=values.indexOf(max)
      const exp=values.map(v=>Math.exp(v-max)), sum=exp.reduce((a,b)=>a+b,0)
      return {label:LABELS[best],score:exp[best]/sum}
    })
    const inferenceMs=Math.round(performance.now()-ready)
    const raw=Array.from(logits.data)
    let diagnostics
    if(diagnostic){
      const repeat=(await session.run(feeds)).logits
      if(!repeat||!(repeat.data instanceof Float32Array)||repeat.data.length!==raw.length||
         Array.from(repeat.data).some(v=>!Number.isFinite(v)))
        throw new BackendError(502,"Unexpected repeat inference output")
      diagnostics={
        inputShape:[rows.length,width],
        inputIds:rows.map((_,i)=>Array.from(ids.slice(i*width,(i+1)*width),Number)),
        attentionMasks:rows.map((_,i)=>Array.from(mask.slice(i*width,(i+1)*width),Number)),
        logits:rows.map((_,i)=>raw.slice(i*4,i*4+4)),
        repeatMaxLogitDifference:Math.max(...raw.map((v,i)=>Math.abs(v-Number(repeat.data[i])))),
        runtimeVersions:ort.env.versions
      }
    }
    return {version:runtime.version,modelSha256:runtime.modelHash,predictions,warm,elapsedMs:Math.round(performance.now()-start),inferenceMs,...(diagnostics?{diagnostics}:{})}
  } finally {busy=false}
}
