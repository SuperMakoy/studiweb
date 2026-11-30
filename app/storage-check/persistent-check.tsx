"use client"
import { useEffect, useState, useRef } from "react"
import { onAuthStateChanged, type User } from "firebase/auth"
import { auth } from "@/lib/firebase"

type Check = { name: string; pass: boolean; detail: string }
const scenarios = ["global", "account", "operations", "disabled", "unhealthy"] as const
const labels = { global: "Shared storage ceiling", account: "Student storage ceiling", operations: "Class A attempt ceiling", disabled: "Emergency upload shutdown", unhealthy: "Unverified usage shutdown" }
export default function PersistentCheck() {
  const [user,setUser] = useState<User|null>(null)
  const [results,setResults] = useState<Check[]>([])
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState("")
  const running = useRef(false)
  useEffect(() => onAuthStateChanged(auth, current => setUser(current)), [])
  async function run() {
    if (running.current || !user || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== "studi-testing") return
    running.current = true; setBusy(true); setResults([]); setMessage("")
    const checks: Check[] = []
    const add = (name: string, pass: boolean, detail: string) => {
      checks.push({name,pass,detail}); setResults([...checks])
    }
    try {
      const token = await user.getIdToken()
      async function call(body: object, credential = token) {
        if (auth.currentUser?.uid !== user!.uid) throw new Error("Session changed")
        const r = await fetch("/api/storage-quota-check", { method:"POST", headers:{"Content-Type":"application/json", ...(credential ? {Authorization:"Bearer "+credential}: {})},
          body:JSON.stringify(body), cache:"no-store", signal:AbortSignal.timeout(60000) })
        const data = await r.json().catch(() => null)
        return { status:r.status,data }
      }
      const unauth = await call({action:"initialize"}, "")
      add("Missing student token rejected", unauth.status === 401 && typeof unauth.data?.error === "string", "HTTP "+unauth.status)
      const init = await call({action:"initialize"})
      if (init.status !== 200 || init.data?.ok !== true) throw new Error("Initialization failed (HTTP "+init.status+"): "+(typeof init.data?.error === "string" ? init.data.error : "Unexpected response"))
      const day = init.data.day
      const expected = {global:"global-quota",account:"account-quota",operations:"operation-budget",disabled:"disabled",unhealthy:"meter-unverified"}
      for (const scenario of scenarios) {
        // Separate HTTP requests compete against the same durable records.
        const rs = await Promise.all([0,1].map(slot => call({action:"attempt",scenario,slot})))
        const outcomes = rs.map(r => r.data?.outcome)
        const closed = scenario === "disabled" || scenario === "unhealthy"
        const accepted = outcomes.filter(x => x === "reserved" || x === "duplicate").length
        const pass = rs.every(r=>r.status===200) && accepted === (closed?0:1) &&
          outcomes.filter(x=>x===expected[scenario]).length === (closed?2:1)
        add(labels[scenario], pass, outcomes.join(" / "))
        if (!closed && pass) {
          const slot = outcomes.findIndex(x => x === "reserved" || x === "duplicate")
          const repeat = await call({action:"attempt",scenario,slot})
          add(labels[scenario]+": replay",repeat.status===200 && repeat.data?.outcome==="duplicate","HTTP "+repeat.status+" — "+(repeat.data?.outcome||"unexpected"))
        }
      }
      const report = await call({action:"report"})
      const rows = Array.isArray(report.data?.results) ? report.data.results : []
      for (const scenario of scenarios) {
        const row = rows.find((r:any)=>r.scenario===scenario)
        add(labels[scenario]+": persisted totals", report.status===200 && report.data?.day===day && row?.pass===true,
          row ? row.reservations+" reservations, "+row.bytes+" test bytes, "+row.attempts+" attempts" : "Missing report")
      }
      // Firebase ID token (not backend IAM): server-only ledger must deny reads.
      const direct = await fetch("https://firestore.googleapis.com/v1/projects/studi-testing/databases/(default)/documents/storageQuotaDiagnostics/"+
        encodeURIComponent(user.uid)+"/runs/"+encodeURIComponent(day)+"/records/global-global",
        {headers:{Authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(10000)})
      const data = await direct.json().catch(()=>null)
      add("Direct student access to quota records denied",direct.status===403 && data?.error?.status==="PERMISSION_DENIED","HTTP "+direct.status)
      setMessage(checks.length===15 && checks.every(r=>r.pass)?"PASS — 15/15 persistent quota checks passed.":
        "REVIEW — "+checks.filter(r=>r.pass).length+"/"+checks.length+" completed checks passed; 15 planned.")
    } catch(e) { setMessage("REVIEW — "+(e instanceof Error?e.message:"Diagnostic failed")) }
    finally {running.current=false;setBusy(false)}
  }
  return <section className="space-y-3 border-t border-white/15 pt-6">
    <h2 className="text-xl font-bold">Persistent quota diagnostics</h2>
    <p className="text-sm text-slate-300">Real testing Firestore records, tiny synthetic quotas, no R2 requests. Repeated runs reuse the same daily test records; counters are not reset.</p>
    {!user?<p>Sign in to your testing account first.</p>:<button type="button" disabled={busy} onClick={run} className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-semibold disabled:opacity-50">{busy?"Running database tests...":"Run persistent quota checks"}</button>}
    <div aria-live="polite" className="space-y-2">{results.map(r=><div key={r.name} className="rounded-lg border border-white/15 p-3"><div className="flex justify-between gap-2"><p>{r.name}</p><span className={r.pass?"text-emerald-300":"text-rose-300"}>{r.pass?"PASS":"REVIEW"}</span></div><p className="text-xs text-slate-400">{r.detail}</p></div>)}
    {message&&<p role="status" className="rounded-lg border border-white/15 p-3 font-semibold">{message}</p>}</div>
    <p className="text-xs text-slate-400">Reservation prototype only. These tests exercise actual atomic Firestore commits, not actual R2 usage, upload completion, operation metering or production billing.</p>
  </section>
}
