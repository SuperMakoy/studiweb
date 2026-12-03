"use client"
import {useRef,useState} from "react"
const LEVELS=["Remember","Understand","Apply","Analyze"]
type Counts={quizzes:number;total:number;matched:number;matrix:number[][];requested:number[];intended:number[];actual:number[]}
type Report={total:Counts;byDifficulty:Record<string,Counts>;models:(Counts&{version:string;modelSha256:string;groqModel:string})[];updatedAt:string|null}
const fmt=(n:number)=>n.toLocaleString()
const agreement=(c:Counts)=>c.total?(100*c.matched/c.total).toFixed(1)+"%":"—"
export default function AlignmentMonitor({code,onUnauthorized}:{code:string;onUnauthorized:()=>void}){
 const [report,setReport]=useState<Report|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("")
 const running=useRef(false)
 async function load(){
  if(running.current||!code)return
  running.current=true;setBusy(true);setError("");setReport(null)
  try{
   const response=await fetch("/api/admin-alignment",{method:"POST",headers:{Authorization:"Bearer "+code},cache:"no-store",signal:AbortSignal.timeout(40000)})
   const data=await response.json().catch(()=>null)
   if(response.status===401||response.status===404){onUnauthorized();return}
   if(!response.ok||!data?.total||!data?.byDifficulty||!Array.isArray(data?.models))throw Error(data?.error||"Alignment analytics unavailable")
   setReport(data)
  }catch(e){setError(e instanceof Error?e.message:"Alignment analytics unavailable")}
  finally{running.current=false;setBusy(false)}
 }
 const t=report?.total
 return <section className="rounded-xl border border-white/10 p-5 space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Cognitive alignment monitoring</h2><p className="text-xs text-slate-400 mt-1">All student file quizzes saved since monitoring began · No daily reset</p></div><button onClick={load} disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy?"Loading...":report?"Refresh alignment":"Load alignment"}</button></div>
  <p className="text-xs text-slate-400">Agreement between Groq's intended level and STUDI's predicted level, not measured classification accuracy. Earlier quizzes and unsaved legacy requests are excluded.</p>
  {error&&<p role="alert" className="text-sm text-rose-300">{error} — alignment unknown.</p>}
  {!report&&!busy&&!error&&<p className="text-sm text-slate-400">Load the cumulative report when needed. No automatic refresh.</p>}
  {report&&t&&<>
   <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{[{label:"Saved quizzes",value:fmt(t.quizzes)},{label:"Questions",value:fmt(t.total)},{label:"Agreement",value:agreement(t)},{label:"Disagreements",value:fmt(t.total-t.matched)}].map(x=><div key={x.label} className="rounded-xl border border-white/10 bg-white/5 p-3"><p className="text-xs text-slate-400">{x.label}</p><p className="text-xl font-semibold tabular-nums mt-1">{x.value}</p></div>)}</div>
   {!t.total?<p className="text-sm text-slate-400">No quizzes recorded since monitoring began.</p>:<>
   <h3 className="text-sm font-semibold">Groq–STUDI agreement matrix</h3><p className="text-xs text-slate-400">Rows: Groq intended · Columns: STUDI predicted</p>
   <div className="overflow-x-auto"><table className="w-full text-xs text-center tabular-nums"><thead><tr><th className="text-left p-2">Level</th>{LEVELS.map(l=><th key={l} className="p-2">{l}</th>)}</tr></thead><tbody>{t.matrix.map((row,i)=><tr key={LEVELS[i]}><th scope="row" className="text-left p-2 font-normal text-slate-300">{LEVELS[i]}</th>{row.map((n,j)=><td key={j} className={"p-2 border border-white/5 "+(n?(i===j?"bg-emerald-500/20 text-emerald-200":"bg-amber-500/20 text-amber-200"):"text-slate-500")}>{fmt(n)}</td>)}</tr>)}</tbody></table></div>
   <h3 className="text-sm font-semibold">Requested vs intended vs predicted</h3>
   <div className="overflow-x-auto"><table className="w-full text-sm tabular-nums"><thead className="text-xs text-slate-400"><tr><th className="text-left p-2">Level</th>{["Requested","Groq","STUDI"].map(l=><th key={l} className="text-right p-2">{l}</th>)}</tr></thead><tbody>{LEVELS.map((l,i)=><tr key={l} className="border-t border-white/5"><td className="p-2">{l}</td>{[t.requested[i],t.intended[i],t.actual[i]].map((n,j)=><td key={j} className="text-right p-2">{fmt(n)}</td>)}</tr>)}</tbody></table></div>
   <h3 className="text-sm font-semibold">By difficulty</h3>
   <div className="grid gap-3 sm:grid-cols-3">{Object.entries(report.byDifficulty).map(([d,c])=><div key={d} className="rounded-lg border border-white/10 p-3"><p className="capitalize text-sm text-slate-300">{d}</p><p className="text-lg font-semibold tabular-nums">{agreement(c)}</p><p className="text-xs text-slate-400">{fmt(c.matched)}/{fmt(c.total)} matched · {fmt(c.quizzes)} quizzes</p></div>)}</div>
   <h3 className="text-sm font-semibold">Model versions</h3>
   {report.models.map(m=><div key={m.modelSha256+m.version+m.groqModel} className="rounded-lg border border-white/10 p-3 text-xs space-y-1"><p className="font-semibold">{m.version} · {agreement(m)}</p><p className="text-slate-400 break-all">Groq: {m.groqModel}</p><p className="text-slate-400 break-all">SHA-256: {m.modelSha256}</p><p>{fmt(m.matched)}/{fmt(m.total)} matched · {fmt(m.quizzes)} quizzes</p></div>)}
   </>}
   <p className="text-xs text-slate-400">{report.updatedAt?"Last recorded change: "+new Date(report.updatedAt).toLocaleString():"No recorded changes yet."}</p>
  </>}
 </section>
}
