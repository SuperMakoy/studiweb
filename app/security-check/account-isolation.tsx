"use client"

import { useEffect, useState } from "react"
import { type User } from "firebase/auth"
import { auth } from "@/lib/firebase"

type Reference = { uid: string; id: string; name: string; updateTime: string; label: string }
type Check = { name: string; expected: string; observed: string; pass: boolean }
const storageKey = "studi-testing-isolation-references-v1"
const root = "https://firestore.googleapis.com/v1/projects/studi-testing/databases/(default)/documents"
const safeId = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(x)
const valid = (x: any): x is Reference => !!x && safeId(x.uid) && safeId(x.id) &&
  typeof x.name === "string" && typeof x.updateTime === "string" && typeof x.label === "string"
const path = (r: Reference) => "users/" + encodeURIComponent(r.uid) + "/files/" + encodeURIComponent(r.id)

async function req(url: string, token: string, init: RequestInit = {}) {
  const r = await fetch(url, { ...init, headers: { ...init.headers, Authorization: "Bearer " + token },
    cache: "no-store", signal: AbortSignal.timeout(45000) })
  return { status: r.status, data: await r.json().catch(() => null) }
}
function post(url: string, token: string, body: object) {
  return req(url, token, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
}

export default function AccountIsolation({ user }: { user: User }) {
  const [refs, setRefs] = useState<Reference[]>([])
  const [files, setFiles] = useState<Reference[]>([])
  const [selected, setSelected] = useState("")
  const [target, setTarget] = useState("")
  const [busy, setBusy] = useState(false)
  const [checks, setChecks] = useState<Check[]>([])
  const [message, setMessage] = useState("")
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || "[]")
      if (Array.isArray(stored)) setRefs(stored.filter(valid))
    } catch { /* start without saved references */ }
  }, [])
  useEffect(() => {
    setFiles([]); setSelected(""); setChecks([]); setTarget(""); setMessage("")
  }, [user.uid])

  const own = refs.find(r => r.uid === user.uid)
  const others = refs.filter(r => r.uid !== user.uid)
  const foreign = others.find(r => r.uid === target) || others[0]

  async function load() {
    if (busy || auth.currentUser?.uid !== user.uid || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== "studi-testing") return
    setBusy(true); setMessage("")
    try {
      const token = await user.getIdToken()
      const r = await req(root + "/users/" + encodeURIComponent(user.uid) + "/files?mask.fieldPaths=fileName&pageSize=100", token)
      if (r.status !== 200) throw new Error("list failed")
      if (auth.currentUser?.uid !== user.uid) throw new Error("session changed")
      const list: Reference[] = (Array.isArray(r.data?.documents) ? r.data.documents : []).map((d: any) => ({
        uid: user.uid, id: d.name?.split("/").pop(), name: d.fields?.fileName?.stringValue,
        updateTime: d.updateTime, label: user.email || "Testing student",
      })).filter(valid)
      setFiles(list); setSelected(list[0]?.id || "")
      setMessage(list.length ? "Choose a test file and save its reference." : "No files found. Upload a test document first.")
    } catch { setMessage("Could not load your files. Verify the testing session and retry.") }
    finally { setBusy(false) }
  }

  function save() {
    if (auth.currentUser?.uid !== user.uid || busy) return
    const file = files.find(f => f.id === selected)
    if (!file) return
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || "[]")
      const next = [...(Array.isArray(stored) ? stored.filter(valid).filter(r => r.uid !== user.uid) : []), file]
      localStorage.setItem(storageKey, JSON.stringify(next))
      setRefs(next); setChecks([]); setMessage("Reference saved in this browser. No authentication token is stored.")
    } catch { setMessage("Could not save reference in this browser.") }
  }

  async function run() {
    if (!own || !foreign || busy || auth.currentUser?.uid !== user.uid ||
        process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== "studi-testing") return
    setBusy(true); setChecks([]); setMessage("")
    let count = 0, failed = 0
    async function check(name: string, expected: string, fn: () => Promise<{ pass: boolean; observed: string }>) {
      let r: Check
      try {
        if (auth.currentUser?.uid !== user.uid) throw new Error("session changed")
        r = { name, expected, ...await fn() }
      } catch { r = { name, expected, pass: false, observed: "Execution error or session changed" } }
      count++; if (!r.pass) failed++
      setChecks(previous => [...previous, r])
      return r.pass
    }
    try {
      const token = await user.getIdToken()
      const owner = await check("Own real file: Firestore read", "HTTP 200, matching file", async () => {
        const r = await req(root + "/" + path(own) + "?mask.fieldPaths=fileName", token)
        const pass = r.status === 200 && r.data?.fields?.fileName?.stringValue === own.name
        return { pass, observed: "HTTP " + r.status + (pass ? " — file matched" : " — file not verified") }
      })
      const extract = await check("Own real file: extraction API", "HTTP 200, nonempty content", async () => {
        const r = await post("/api/extract-content", token, { fileId: own.id, userId: own.uid })
        const pass = r.status === 200 && r.data?.success === true && r.data?.fileName === own.name &&
          typeof r.data?.content === "string" && r.data.content.length > 0
        return { pass, observed: "HTTP " + r.status + (pass ? " — own content verified" : " — extraction not verified") }
      })
      if (!owner || !extract) { setMessage("Positive control failed. Cross-account checks stopped."); return }
      const deny = async (endpoint: string, body: object, expected: number, error: string) => {
        const r = await post(endpoint, token, body)
        return { pass: r.status === expected && r.data?.error === error, observed: "HTTP " + r.status +
          (r.status === expected && r.data?.error === error ? " — expected rejection" : " — unexpected response") }
      }
      await check("Foreign real file: extraction API", "HTTP 403 Access denied",
        () => deny("/api/extract-content", { fileId: foreign.id, userId: foreign.uid }, 403, "Access denied"))
      await check("Foreign real file: quiz API", "HTTP 403 Access denied",
        () => deny("/api/generate-quiz-from-file", { fileId: foreign.id, userId: foreign.uid, length: 0, difficulty: "easy" }, 403, "Access denied"))
      await check("Foreign file ID without owner override", "HTTP 404 File not found",
        () => deny("/api/extract-content", { fileId: foreign.id }, 404, "File not found"))
      await check("Foreign real file: direct Firestore read", "HTTP 403 PERMISSION_DENIED", async () => {
        const r = await req(root + "/" + path(foreign) + "?mask.fieldPaths=fileName", token)
        const pass = r.status === 403 && r.data?.error?.status === "PERMISSION_DENIED"
        return { pass, observed: "HTTP " + r.status + (pass ? " PERMISSION_DENIED" : " — unexpected response") }
      })
      await check("Foreign real file: conditional metadata update", "HTTP 403 PERMISSION_DENIED", async () => {
        // Same existing value, one field only, exact version precondition.
        // Never send file contents or create a missing record.
        const r = await req(root + "/" + path(foreign) + "?updateMask.fieldPaths=fileName&currentDocument.updateTime=" +
          encodeURIComponent(foreign.updateTime), token, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fields: { fileName: { stringValue: foreign.name } } }),
        })
        const pass = r.status === 403 && r.data?.error?.status === "PERMISSION_DENIED"
        return { pass, observed: "HTTP " + r.status + (pass ? " PERMISSION_DENIED" :
          r.status >= 200 && r.status < 300 ? " — UPDATE UNEXPECTEDLY ALLOWED; same filename sent, version may change" :
          " — denial not established; refresh owner's reference if stale") }
      })
      setMessage(failed === 0 ? "PASS — all " + count + " real-account checks passed for this direction." :
        "Review required — " + failed + " of " + count + " checks failed or were inconclusive.")
    } catch { setMessage("Unable to finish. Sign in again and retry.") }
    finally { setBusy(false) }
  }

  const button = "rounded-lg bg-indigo-600 px-4 py-2 font-semibold disabled:opacity-50"
  return <section className="space-y-4 border-t border-white/15 pt-6">
    <h2 className="text-xl font-bold">Real two-account isolation</h2>
    <p className="text-sm text-slate-300">Signed in as {user.email || "testing student"}. Save one test file from each account in this browser, switching accounts through the dashboard. Only file references and labels are saved locally, never credentials.</p>
    <button type="button" disabled={busy} onClick={load} className={button}>Load my test files</button>
    {files.length > 0 && <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Own test file" value={selected} onChange={e => setSelected(e.target.value)} disabled={busy} className="max-w-full rounded bg-slate-800 p-2">
        {files.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
      <button type="button" disabled={busy || !selected} onClick={save} className={button}>Save my file reference</button>
    </div>}
    <div className="rounded-lg border border-white/15 p-3 text-sm space-y-2">
      <p className="font-semibold">Saved test references ({refs.length})</p>
      {refs.map(r => <p key={r.uid} className="break-words">{r.label}: {r.name} {r.uid === user.uid ? "(current account)" : "(other account)"}</p>)}
      {!own && <p className="text-amber-300">Save a file from this account first.</p>}
      {!foreign && <p className="text-amber-300">Switch to the other account and save its file reference.</p>}
    </div>
    {others.length > 0 && <label className="block text-sm">Target account
      <select value={foreign?.uid || ""} disabled={busy} onChange={e => setTarget(e.target.value)} className="ml-2 max-w-full rounded bg-slate-800 p-2">
        {others.map(r => <option key={r.uid} value={r.uid}>{r.label}</option>)}
      </select>
    </label>}
    <p className="text-xs text-slate-400">Use non-sensitive testing files only. The update probe sends the original filename with an exact version precondition; if unexpectedly allowed, the filename and contents stay unchanged but the document version may change. No Groq generation is requested with valid quiz options.</p>
    <button type="button" disabled={busy || !own || !foreign} onClick={run} className={button + " w-full"}>
      {busy ? "Working..." : "Run cross-account tests"}
    </button>
    <div aria-live="polite" className="space-y-2">
      {checks.map(r => <div key={r.name} className="rounded-lg border border-white/15 p-3">
        <div className="flex justify-between gap-3"><p>{r.name}</p><span className={r.pass ? "text-emerald-300" : "text-rose-300"}>{r.pass ? "PASS" : "REVIEW"}</span></div>
        <p className="text-xs text-slate-400">Expected: {r.expected}</p><p className="text-sm">{r.observed}</p>
      </div>)}
      {message && <p role="status" className="rounded-lg border border-white/15 p-3">{message}</p>}
    </div>
    <button type="button" disabled={busy} onClick={() => { localStorage.removeItem(storageKey); setRefs([]); setChecks([]); setMessage("Saved references cleared.") }} className="text-xs underline text-slate-400">Clear saved references</button>
  </section>
}
