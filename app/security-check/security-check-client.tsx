"use client"

import { useEffect, useRef, useState } from "react"
import { onAuthStateChanged, type User } from "firebase/auth"
import { auth } from "@/lib/firebase"
import AccountIsolation from "./account-isolation"

type Result = { name: string; expected: string; observed: string; pass: boolean }
type Payload = { status: number; data: any }

const quiz = "/api/generate-quiz-from-file"
const extract = "/api/extract-content"
const root = "https://firestore.googleapis.com/v1/projects/studi-testing/databases/(default)/documents"

async function request(url: string, init: RequestInit = {}): Promise<Payload> {
  const response = await fetch(url, {
    ...init, cache: "no-store", signal: AbortSignal.timeout(45000),
  })
  const data = await response.json().catch(() => null)
  return { status: response.status, data }
}

function api(path: string, body: object, token?: string) {
  return request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
}

function forgedToken(token: string) {
  // Keep the real header and claims, alter a signature character only.
  const parts = token.split(".")
  if (parts.length !== 3 || !parts[2]) throw new Error("Unexpected token format")
  parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1)
  return parts.join(".")
}

export default function SecurityCheckClient() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<Result[]>([])
  const [message, setMessage] = useState("")
  const running = useRef(false)

  useEffect(() => onAuthStateChanged(auth, current => {
    setUser(current)
    setLoading(false)
  }), [])

  async function run() {
    if (running.current || !user || auth.currentUser?.uid !== user.uid ||
        process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== "studi-testing") return
    running.current = true
    setBusy(true)
    setResults([])
    setMessage("")
    let failed = 0
    let completed = 0
    async function record(name: string, expected: string, fn: () => Promise<{pass: boolean; observed: string}>) {
      let result: Result
      try {
        result = { name, expected, ...await fn() }
      } catch {
        result = { name, expected, pass: false, observed: "Network or execution error; test not verified" }
      }
      completed++
      if (!result.pass) failed++
      setResults(previous => [...previous, result])
      return result.pass
    }
    try {
      const token = await user.getIdToken()
      const forged = forgedToken(token)
      const id = "security-probe-" + crypto.randomUUID()
      const otherUid = "security-other-" + crypto.randomUUID()
      const body = { fileId: id, length: 0, difficulty: "easy" }
      const headers = { Authorization: `Bearer ${token}` }
      const deny = async (path: string, data: object, expected: number, credential?: string, errorMessage?: string) => {
        const r = await api(path, data, credential)
        return { pass: r.status === expected && typeof r.data?.error === "string" &&
          (!errorMessage || r.data.error === errorMessage), observed: `HTTP ${r.status}` +
          (r.status === expected && (!errorMessage || r.data?.error === errorMessage) && typeof r.data?.error === "string" ? " — expected application rejection" : " — unexpected response") }
      }
      const rulesDenied = (r: Payload) => r.status === 403 && r.data?.error?.status === "PERMISSION_DENIED"
      const ruleRead = async (path: string) => {
        const r = await request(root + "/" + path, { headers })
        return { pass: rulesDenied(r), observed: `HTTP ${r.status}${rulesDenied(r) ? " PERMISSION_DENIED" : " — unexpected response"}` }
      }
      const ruleWrite = async (path: string) => {
        // Create only: never overwrite any existing document. No user content.
        const url = root + "/" + path
        let r: Payload
        try {
          r = await request(url + "?currentDocument.exists=false", {
            method: "PATCH", headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({ fields: { securityDiagnostic: { booleanValue: true } } }),
          })
        } catch {
          return { pass: false, observed: "Write outcome unknown. Inspect synthetic path: " + path }
        }
        if (rulesDenied(r)) return { pass: true, observed: "HTTP 403 PERMISSION_DENIED" }
        if (r.status >= 200 && r.status < 300) {
          let cleaned = false
          if (typeof r.data?.updateTime === "string") {
            try {
              const cleanup = await request(url + "?currentDocument.updateTime=" + encodeURIComponent(r.data.updateTime), {
                method: "DELETE", headers,
              })
              cleaned = cleanup.status >= 200 && cleanup.status < 300
            } catch { /* report cleanup failure */ }
          }
          return { pass: false, observed: "WRITE UNEXPECTEDLY ALLOWED. " + (cleaned ? "Synthetic record removed." : "Check and remove synthetic record: " + path) }
        }
        return { pass: false, observed: `HTTP ${r.status} — denial not established` }
      }

      const control = await record("Backend positive control", "HTTP 200, all checks passed", async () => {
        const r = await api("/api/backend-check", {}, token)
        return { pass: r.status === 200 && r.data?.ok === true && r.data?.stage === "all-checks-passed", observed: `HTTP ${r.status}${r.data?.ok === true ? " — backend check passed" : " — backend check not verified"}` }
      })
      const directControl = await record("Firestore own profile positive control", "HTTP 200, matching owner", async () => {
        const r = await request(root + "/users/" + encodeURIComponent(user.uid) + "?mask.fieldPaths=uid", { headers })
        return { pass: r.status === 200 && r.data?.fields?.uid?.stringValue === user.uid, observed: `HTTP ${r.status}${r.data?.fields?.uid?.stringValue === user.uid ? " — owner matched" : " — owner not verified"}` }
      })
      if (!control || !directControl) {
        setMessage("Positive control failed. Remaining tests not run; verify testing session and backend.")
        return
      }

      for (const [name, path] of [["Quiz", quiz], ["Extraction", extract]] as const) {
        await record(name + ": missing token", "HTTP 401", () => deny(path, body, 401))
        await record(name + ": malformed token", "HTTP 401", () => deny(path, body, 401, "fake-token"))
        await record(name + ": tampered signature", "HTTP 401", () => deny(path, body, 401, forged))
        await record(name + ": mismatched owner UID", "HTTP 403 Access denied", () => deny(path, { ...body, userId: otherUid }, 403, token, "Access denied"))
      }
      for (const [name, path] of [["Legacy quiz", "/api/generate-quiz"], ["Study chat", "/api/study-chat"], ["Legacy upload", "/api/process-file"]] as const) {
        // Empty input also prevents AI calls if an auth regression occurs.
        await record(name + ": missing token", "HTTP 401", () => deny(path, {}, 401))
        await record(name + ": malformed token", "HTTP 401", () => deny(path, {}, 401, "fake-token"))
        await record(name + ": tampered signature", "HTTP 401", () => deny(path, {}, 401, forged))
      }
      await record("Study chat: mismatched owner", "HTTP 403 Access denied",
        () => deny("/api/study-chat", { fileId: id, userId: otherUid, message: "" }, 403, token, "Access denied"))
      await record("Study chat: nonexistent owned file", "HTTP 404 File not found",
        () => deny("/api/study-chat", { fileId: id, message: "Synthetic diagnostic", chatHistory: [] }, 404, token, "File not found"))
      await record("Legacy quiz: invalid input", "HTTP 400", () => deny("/api/generate-quiz", {}, 400, token))
      await record("Legacy upload: invalid input", "HTTP 400", () => deny("/api/process-file", {}, 400, token))
      await record("Legacy upload: valid synthetic TXT", "HTTP 200, matching text", async () => {
        const form = new FormData()
        form.append("file", new Blob(["STUDI security diagnostic"], { type: "text/plain" }), "security-test.txt")
        const r = await request("/api/process-file", { method: "POST", headers, body: form })
        const pass = r.status === 200 && r.data?.success === true && r.data?.content === "STUDI security diagnostic"
        return { pass, observed: "HTTP " + r.status + (pass ? " — synthetic text matched" : " — text not verified") }
      })
      await record("Quiz: direct evaluator content rejected", "HTTP 403 evaluator access required",
        () => deny(quiz, { ...body, userId: user.uid, content: "" }, 403, token, "Direct evaluator uploads require authorized evaluator access"))
      await record("Firestore: foreign owner read (synthetic path)", "HTTP 403 PERMISSION_DENIED",
        () => ruleRead("users/" + otherUid + "/files/" + id))
      await record("Firestore: foreign owner create (synthetic path)", "HTTP 403 PERMISSION_DENIED",
        () => ruleWrite("users/" + otherUid + "/files/" + id))
      await record("Firestore: direct generated quiz create", "HTTP 403 PERMISSION_DENIED",
        () => ruleWrite("generatedQuizzes/" + id))
      setMessage(failed === 0 ? `PASS — all ${completed} checks passed.` : `Review required — ${failed} of ${completed} checks failed or were inconclusive.`)
    } catch {
      setMessage("Unable to start or complete diagnostics. Sign in again and retry.")
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  const passed = results.filter(r => r.pass).length
  return (
    <main className="min-h-screen bg-[#0b0b18] text-white p-4 sm:p-8">
      <section className="mx-auto max-w-3xl space-y-5 rounded-xl border border-white/15 p-6">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold tracking-widest text-indigo-300">STUDI / TESTING ONLY</p>
          <a href="/dashboard" className="text-sm text-indigo-300 underline">Dashboard</a>
        </div>
        <h1 className="text-2xl font-bold">Security diagnostics</h1>
        <p className="text-sm text-slate-300">Firebase project: studi-testing. Checks the quiz and extraction APIs plus direct Firestore permissions. Existing records are never targeted for writes.</p>
        <p className="text-sm text-slate-400">Write-denial probes use unique synthetic documents. If unexpectedly allowed, cleanup is attempted and any unresolved path is reported. No tokens or file contents are displayed.</p>
        {loading ? <p>Checking session...</p> : !user ? <p>Sign in to <a href="/" className="underline">STUDI</a> using a testing account first.</p> :
          <button type="button" disabled={busy} onClick={run} className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-semibold disabled:opacity-50">
            {busy ? "Running checks..." : "Run all security tests"}
          </button>}
        <div aria-live="polite" className="space-y-2">
          {results.length > 0 && <p className="text-sm font-medium">{passed}/{results.length} completed checks passed · 28 planned</p>}
          {results.map(r => <div key={r.name} className="rounded-lg border border-white/15 p-3">
            <div className="flex items-start justify-between gap-3">
              <p className="font-medium">{r.name}</p>
              <span className={r.pass ? "text-emerald-300 font-semibold" : "text-rose-300 font-semibold"}>{r.pass ? "PASS" : "REVIEW"}</span>
            </div>
            <p className="mt-1 text-xs text-slate-400">Expected: {r.expected}</p>
            <p className="mt-1 break-all text-sm text-slate-200">Observed: {r.observed}</p>
          </div>)}
          {message && <p role="status" className="rounded-lg border border-white/15 p-3 font-semibold">{message}</p>}
        </div>
        <p className="text-xs text-slate-400">The 28 general checks use synthetic foreign-owner paths where applicable. This is not a complete application security audit.</p>
        {user && <AccountIsolation key={user.uid} user={user} />}
      </section>
    </main>
  )
}
