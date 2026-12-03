import "server-only"
import { createHash, randomUUID, timingSafeEqual } from "node:crypto"
import { alignmentWrite, alignmentReport, ALIGNMENT_PATH } from "./classifier/alignment-monitor.mjs"

export class BackendError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message)
    this.name = "BackendError"
  }
}

export function isDocumentId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128 &&
    !value.includes("/") && value !== "." && value !== ".."
}

// Preview-only until a separate production workload identity is provisioned.
function testingConfig() {
  const project = process.env.GCP_PROJECT_ID
  const number = process.env.GCP_PROJECT_NUMBER
  const pool = process.env.GCP_WORKLOAD_IDENTITY_POOL_ID
  const provider = process.env.GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID
  const account = process.env.GCP_SERVICE_ACCOUNT_EMAIL
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY
  if (process.env.VERCEL_ENV !== "preview" || project !== "studi-testing" ||
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== project ||
      account !== "studi-testing-backend@studi-testing.iam.gserviceaccount.com" ||
      !number || !pool || !provider || !apiKey) {
    throw new BackendError(503, "Testing backend configuration unavailable")
  }

  return {project,number,pool,provider,account,apiKey}
}

async function firestoreAccess(request: Request, config: ReturnType<typeof testingConfig>) {
  const {project,number,pool,provider,account}=config
  const oidc = request.headers.get("x-vercel-oidc-token")
  if (!oidc) throw new BackendError(503, "Vercel identity unavailable")
  const sts = await fetch("https://sts.googleapis.com/v1/token", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      audience: `//iam.googleapis.com/projects/${number}/locations/global/workloadIdentityPools/${pool}/providers/${provider}`,
      grantType: "urn:ietf:params:oauth:grant-type:token-exchange",
      requestedTokenType: "urn:ietf:params:oauth:token-type:access_token",
      subjectTokenType: "urn:ietf:params:oauth:token-type:jwt",
      subjectToken: oidc, scope: "https://www.googleapis.com/auth/cloud-platform",
    }),
    cache: "no-store", signal: AbortSignal.timeout(10000),
  })
  if (!sts.ok) throw new BackendError(502, "Google identity exchange failed")
  const federated = await sts.json()
  if (typeof federated.access_token !== "string") throw new BackendError(502, "Google identity exchange failed")
  const iam = await fetch(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(account)}:generateAccessToken`, {
    method: "POST", headers: {
      Authorization: `Bearer ${federated.access_token}`, "Content-Type": "application/json",
    },
    body: JSON.stringify({ scope: ["https://www.googleapis.com/auth/datastore"], lifetime: "600s" }),
    cache: "no-store", signal: AbortSignal.timeout(10000),
  })
  if (!iam.ok) throw new BackendError(502, "Backend impersonation failed")
  const temporary = await iam.json()
  if (typeof temporary.accessToken !== "string") throw new BackendError(502, "Backend impersonation failed")

  const root = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`
  const headers = { Authorization: `Bearer ${temporary.accessToken}` }
  return {root,headers}
}

export async function studentBackend(request: Request) {
  const config=testingConfig()
  const {project,apiKey}=config

  const header = request.headers.get("authorization") || ""
  const token = header.startsWith("Bearer ") ? header.slice(7) : ""
  const parts = token.split(".")
  if (!token || token.length > 8192 || parts.length !== 3) {
    throw new BackendError(401, "Please sign in to STUDI")
  }
  let claims: { aud?: string; iss?: string; sub?: string }
  try {
    claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"))
  } catch {
    throw new BackendError(401, "Invalid student session")
  }
  if (!claims || claims.aud !== project || claims.iss !== `https://securetoken.google.com/${project}` ||
      !isDocumentId(claims.sub)) throw new BackendError(401, "Invalid student session")

  // Claims alone are not trusted. Firebase validates the ID token.
  const lookup = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: token }), cache: "no-store", signal: AbortSignal.timeout(10000),
  })
  if (!lookup.ok) throw new BackendError(lookup.status >= 500 ? 502 : 401, "Student authentication failed")
  const identity = await lookup.json()
  const uid = identity.users?.[0]?.localId
  if (!isDocumentId(uid) || uid !== claims.sub || identity.users?.[0]?.disabled) {
    throw new BackendError(401, "Invalid student session")
  }

  const {root,headers}=await firestoreAccess(request,config)
  function quotaStore(prefix: string) {
      const database = `projects/${project}/databases/(default)/documents/`
      const checked = (id: string) => {
        if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new BackendError(400, "Invalid diagnostic record")
        return prefix + id
      }
      return {
        async get(id: string) {
          const r = await fetch(`${root}/${checked(id)}`, { headers, cache: "no-store", signal: AbortSignal.timeout(10000) })
          if (r.status === 404) return null
          if (!r.ok) throw new BackendError(502, "Quota ledger read failed")
          const d = await r.json()
          if (typeof d.updateTime !== "string" || typeof d.fields?.state?.stringValue !== "string") throw new BackendError(503, "Quota ledger record invalid")
          return { version: d.updateTime, state: JSON.parse(d.fields.state.stringValue) as unknown }
        },
        async commit(records: { id: string; state: object; version: string | null }[]) {
          const writes = records.map(r => ({
            update: { name: database + checked(r.id), fields: { state: { stringValue: JSON.stringify(r.state) } } },
            currentDocument: r.version === null ? { exists: false } : { updateTime: r.version },
          }))
          const r = await fetch(root + ":commit", { method: "POST", headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({ writes }), cache: "no-store", signal: AbortSignal.timeout(10000) })
          if (r.ok) return true
          const data = await r.json().catch(() => null)
          if (["ABORTED", "FAILED_PRECONDITION", "ALREADY_EXISTS"].includes(data?.error?.status)) return false
          throw new BackendError(502, "Quota ledger commit failed")
        },
      }
  }
  return {
    uid,
    quotaDiagnosticStore(day: string) {
      if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day)) throw new BackendError(400, "Invalid diagnostic day")
      return quotaStore(`storageQuotaDiagnostics/${encodeURIComponent(uid)}/runs/${day}/records/`)
    },
    // Fixed shared namespace, independent of student, deployment and UTC date.
    // Never route arbitrary student requests into this ledger.
    r2ProbeStore() {
      if (process.env.VERCEL_GIT_COMMIT_REF !== "studi-adviser-demo" ||
          process.env.STUDI_R2_PROBE_ENABLED !== "true" ||
          !process.env.STUDI_R2_PROBE_UID || uid !== process.env.STUDI_R2_PROBE_UID)
        throw new BackendError(403, "R2 probe not authorized")
      return quotaStore("storageR2Probe/v1/records/")
    },
    // Separate fixed pilot ledger; existing storage reservations are untouched.
    classifierProbeStore() {
      if (process.env.VERCEL_GIT_COMMIT_REF !== "studi-adviser-demo" ||
          !process.env.STUDI_R2_PROBE_UID || uid !== process.env.STUDI_R2_PROBE_UID)
        throw new BackendError(403, "Classifier probe not authorized")
      return quotaStore("classifierProbe/v1/records/")
    },
    quizClassifierStore() {
      if(process.env.VERCEL_GIT_COMMIT_REF!=="studi-adviser-demo")throw new BackendError(503,"Testing classifier unavailable")
      const studentKey="u_"+createHash("sha256").update(uid).digest("hex")
      const store=quotaStore("quizClassifierPilot/v1/records/")
      // Caller can use only the shared record and authenticated student record.
      const allowed=(id:string)=>{if(id!=="global"&&id!==studentKey)throw new BackendError(403,"Invalid classifier ledger key")}
      return {studentKey,get:(id:string)=>{allowed(id);return store.get(id)},commit:(records:Parameters<typeof store.commit>[0])=>{records.forEach(r=>allowed(r.id));return store.commit(records)}}
    },
    r2FileStore() {
      if (process.env.VERCEL_GIT_COMMIT_REF !== "studi-adviser-demo" || process.env.NEXT_PUBLIC_STUDI_R2_FILES_ENABLED !== "true")
        throw new BackendError(503, "Testing R2 files are disabled")
      return quotaStore("storageR2Files/v1/records/")
    },
    async saveR2FileMetadata(id: string, name: string, mime: string, size: number) {
      if (!/^r2_[a-f0-9]{20}$/.test(id)) throw new BackendError(400,"Invalid R2 ID")
      const now = { timestampValue: new Date().toISOString() }
      const fields = {fileName:encodeValue(name),displayName:encodeValue(name),fileType:encodeValue(mime),
        fileSize:encodeValue(size),storageProvider:encodeValue("r2"),uploadedAt:now,lastModified:now}
      const r=await fetch(`${root}/users/${encodeURIComponent(uid)}/files?documentId=${id}`,{
        method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({fields}),cache:"no-store",signal:AbortSignal.timeout(10000)
      })
      if(!r.ok)throw new BackendError(502,"Stored file could not be registered in library; contact administrator")
    },
    async readOwnedFile(fileId: string) {
      if (!isDocumentId(fileId)) throw new BackendError(400, "Invalid file ID")
      const response = await fetch(`${root}/users/${encodeURIComponent(uid)}/files/${encodeURIComponent(fileId)}`, {
        headers, cache: "no-store", signal: AbortSignal.timeout(10000),
      })
      if (response.status === 404) throw new BackendError(404, "File not found")
      if (!response.ok) throw new BackendError(502, "File lookup failed")
      const data = await response.json()
      if (/^r2_[a-f0-9]{20}$/.test(fileId)) {
        const {readR2StudyFile}=await import("./storage/live-files")
        return readR2StudyFile(quotaStore("storageR2Files/v1/records/"),uid,fileId)
      }
      const fileData = data.fields?.fileData?.stringValue
      const fileType = data.fields?.fileType?.stringValue
      const fileName = data.fields?.fileName?.stringValue
      if (typeof fileData !== "string" || typeof fileType !== "string" || typeof fileName !== "string") {
        throw new BackendError(422, "Stored file metadata is invalid")
      }
      return { fileData, fileType, fileName }
    },
    async saveGeneratedQuiz(input: { fileId: string; fileName: string; difficulty: string; questions: unknown[]; classification?: object }) {
      const fields = {
        fileId: encodeValue(input.fileId),
        userId: encodeValue(uid),
        fileName: encodeValue(input.fileName),
        difficulty: encodeValue(input.difficulty),
        questions: encodeValue(input.questions),
        ...(input.classification?{classification:encodeValue(input.classification)}:{}),
        createdAt: { timestampValue: new Date().toISOString() },
        evaluationStatus: encodeValue("pending"),
      }
      if(process.env.VERCEL_GIT_COMMIT_REF!=="studi-adviser-demo"||!input.classification)throw new BackendError(503,"Classified quiz save unavailable")
      const database=`projects/${project}/databases/(default)/documents`
      const writes=[{update:{name:database+"/generatedQuizzes/"+randomUUID(),fields},currentDocument:{exists:false}},alignmentWrite(database,input)]
      const response = await fetch(root+":commit", {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ writes }), cache: "no-store", signal: AbortSignal.timeout(10000),
      })
      if (!response.ok) throw new BackendError(502, "Quiz record could not be saved")
    },
  }
}

// Administrator can read only the fixed aggregate document after authentication.
export async function readAdminAlignment(request: Request) {
  if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="studi-adviser-demo"||
     process.env.GCP_PROJECT_ID!=="studi-testing"||process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!=="studi-testing")
    throw new BackendError(404,"Admin dashboard unavailable")
  const code=process.env.STUDI_ADMIN_CODE
  if(!code||code.length<8||code.length>256)throw new BackendError(503,"Admin access code not configured")
  const header=request.headers.get("authorization")||""
  const supplied=header.startsWith("Bearer ")?header.slice(7):""
  const hash=(s:string)=>createHash("sha256").update(s).digest()
  if(!supplied||supplied.length>256||!timingSafeEqual(hash(supplied),hash(code)))throw new BackendError(401,"Incorrect access code")
  const {root,headers}=await firestoreAccess(request,testingConfig())
  const response=await fetch(root+"/"+ALIGNMENT_PATH,{headers,cache:"no-store",signal:AbortSignal.timeout(10000)})
  if(response.status===404)return {...alignmentReport(null),updatedAt:null}
  if(!response.ok)throw new BackendError(502,"Alignment analytics unavailable")
  const data=await response.json()
  return {...alignmentReport(data.fields),updatedAt:data.updateTime||null}
}

function encodeValue(value: unknown): Record<string, unknown> {
  if (value === null) return { nullValue: null }
  if (typeof value === "string") return { stringValue: value }
  if (typeof value === "boolean") return { booleanValue: value }
  if (typeof value === "number" && Number.isFinite(value)) {
    return Number.isSafeInteger(value) ? { integerValue: String(value) } : { doubleValue: value }
  }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } }
  if (typeof value === "object" && value !== null) {
    return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k,v]) => [k, encodeValue(v)])) } }
  }
  throw new BackendError(422, "Invalid quiz record")
}
