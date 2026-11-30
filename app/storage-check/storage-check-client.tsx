"use client"
import { useState } from "react"
import PersistentCheck from "./persistent-check"
import OperationCheck from "./operation-check"
import CombinedCheck from "./combined-check"
import R2Probe from "./r2-probe"
import { runQuotaChecks, type QuotaCheck } from "@/lib/storage/quota-simulation"
import { TESTING_LIMITS, PRODUCTION_LIMITS } from "@/lib/storage/quota-policy"

export default function StorageCheckClient() {
  const [results, setResults] = useState<QuotaCheck[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function run() {
    if (busy) return
    setBusy(true); setResults([]); setError("")
    try { setResults(await runQuotaChecks()) }
    catch { setError("Simulation could not complete") }
    finally { setBusy(false) }
  }
  const passed = results.filter(r => r.pass).length
  return <main className="min-h-screen bg-[#0b0b18] text-white p-4 sm:p-8">
    <section className="mx-auto max-w-3xl space-y-5 rounded-xl border border-white/15 p-6">
      <div className="flex justify-between gap-3"><p className="text-xs text-indigo-300 font-semibold tracking-widest">STUDI / OFFLINE SIMULATION</p><a className="text-indigo-300 text-sm underline" href="/dashboard">Dashboard</a></div>
      <h1 className="text-2xl font-bold">Storage cost-control diagnostics</h1>
      <p className="text-slate-300 text-sm">The offline simulations below make no R2 or Firestore requests. No credentials or real data are used. All counters are reset for each simulation.</p>
      <div className="grid grid-cols-2 gap-3 text-sm">
        {[["Testing", TESTING_LIMITS], ["Production (proposed)", PRODUCTION_LIMITS]].map(([name, value]) => {
          const limits = value as typeof TESTING_LIMITS
          return <div key={String(name)} className="rounded-lg border border-white/15 p-3 space-y-1">
            <p className="font-semibold">{String(name)}</p>
            <p>{limits.globalBytes/1e9} GB storage</p><p>{limits.classA.toLocaleString()} Class A</p><p>{limits.classB.toLocaleString()} Class B</p>
          </div>
        })}
      </div>
      <p className="text-sm text-slate-400">Proposed: 50 MB/file, 100 MB/account, 30 admitted operations/minute per account. Combined headroom: 2 GB, 200,000 Class A, 2 million Class B.</p>
      <button type="button" disabled={busy} onClick={run} className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-semibold disabled:opacity-50">{busy ? "Running..." : "Run all storage simulations"}</button>
      <div aria-live="polite" className="space-y-2">
        {results.length > 0 && <p role="status" className="rounded-lg border border-white/15 p-3 font-semibold">{passed === results.length ? "PASS" : "REVIEW"} — {passed}/{results.length} storage simulations passed.</p>}
        {error && <p role="alert" className="text-rose-300">{error}</p>}
        {results.map(r => <div key={r.name} className="rounded-lg border border-white/15 p-3"><div className="flex justify-between gap-2"><p>{r.name}</p><span className={r.pass ? "text-emerald-300" : "text-rose-300"}>{r.pass ? "PASS" : "REVIEW"}</span></div><p className="text-xs text-slate-400 mt-1">{r.detail}</p></div>)}
      </div>
      <p className="text-xs text-slate-400">Limitations: in-memory policy only, not distributed transaction, actual provider usage, reconciliation, or billing verification. No upload or download endpoint is enabled by this page.</p>
      <PersistentCheck />
      <OperationCheck />
      <CombinedCheck />
      <R2Probe />
      <a href="/admin" className="block text-indigo-300 underline">Open separate admin usage dashboard</a>
    </section>
  </main>
}
