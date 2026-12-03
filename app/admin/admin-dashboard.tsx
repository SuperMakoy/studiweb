"use client"
import {useRef,useState,type FormEvent} from "react"
import AlignmentMonitor from "./alignment-monitor"
type Report={
 startDate:string;endDate:string;storageStart:string;
 reported:{classA:number;classB:number;unclassified:number;total:number;objects:number;pendingUploads:number};
 conservative:{classA:number;classB:number;storageBytes:number};
 ceilings:{classA:number;classB:number;storageBytes:number};warning:boolean;
 operations:{action:string;requests:number;category:string}[];
 buckets:{name:string;payloadBytes:number;metadataBytes:number;objects:number;pendingUploads:number}[];
 authorizesStorage:false
}
const fmt=(n:number)=>n.toLocaleString()
function bytes(n:number){return n>=1e9?(n/1e9).toFixed(2)+" GB":n>=1e6?(n/1e6).toFixed(2)+" MB":n>=1e3?(n/1e3).toFixed(2)+" KB":fmt(n)+" B"}
function UsageCard({label,value,limit,storage=false}:{label:string;value:number;limit:number;storage?:boolean}){
 const percent=100*value/limit
 const format=storage?bytes:fmt
 return <div className="rounded-xl border border-white/10 bg-white/5 p-5 space-y-3">
  <p className="text-sm text-slate-400">{label}</p>
  <p className="text-2xl font-semibold tabular-nums">{format(value)}</p>
  <div className="h-2 overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-label={label} aria-valuenow={Math.min(100,percent)} aria-valuemin={0} aria-valuemax={100}>
   <div className={"h-full rounded-full "+(percent>=100?"bg-rose-400":percent>=80?"bg-amber-400":"bg-indigo-400")} style={{width:Math.min(100,percent)+"%"}}/>
  </div>
  <p className="text-xs text-slate-400">{percent>0&&percent<0.01?"<0.01":percent.toFixed(2)}% of {format(limit)} safety ceiling</p>
 </div>
}
function Bars({rows,format}:{rows:{label:string;value:number}[];format:(v:number)=>string}){
 const max=Math.max(1,...rows.map(r=>r.value))
 return <div className="space-y-4">{rows.length===0?<p className="text-sm text-slate-400">No groups reported.</p>:rows.map(r=><div key={r.label} className="space-y-1">
  <div className="flex justify-between gap-3 text-sm"><span className="break-all">{r.label}</span><span className="tabular-nums">{format(r.value)}</span></div>
  <div className="h-3 rounded bg-slate-800 overflow-hidden"><div className="h-full rounded bg-indigo-400" style={{width:100*r.value/max+"%"}}/></div>
 </div>)}</div>
}
export default function AdminDashboard(){
 const [code,setCode]=useState(""),[authorized,setAuthorized]=useState(false),[busy,setBusy]=useState(false),[report,setReport]=useState<Report|null>(null),[error,setError]=useState("")
 const running=useRef(false)
 async function load(e?:FormEvent){
  e?.preventDefault()
  if(running.current||!code)return
  running.current=true;setBusy(true);setError("");setReport(null)
  try{
   const response=await fetch("/api/storage-usage-check",{method:"POST",headers:{Authorization:"Bearer "+code},cache:"no-store",signal:AbortSignal.timeout(30000)})
   const data=await response.json().catch(()=>null)
   if(response.status===401||response.status===404){setAuthorized(false);setCode("")}
   if(!response.ok){if(data?.authorized===true)setAuthorized(true);throw new Error(data?.error||"HTTP "+response.status)}
   if(data?.authorizesStorage!==false)throw new Error("Unexpected analytics response")
   setAuthorized(true);setReport(data)
  }catch(e){setError(e instanceof Error?e.message:"Usage unavailable")}
  finally{running.current=false;setBusy(false)}
 }
 function logout(){setCode("");setReport(null);setAuthorized(false);setError("")}
 return <main className="min-h-screen bg-[#0b0b18] text-white p-5 sm:p-10">
  <div className="mx-auto max-w-5xl space-y-6">
   <header className="flex items-center justify-between gap-4"><div><p className="text-xs tracking-widest font-semibold text-indigo-300">STUDI / ADMIN</p><h1 className="text-2xl sm:text-3xl font-bold mt-1">Storage monitoring</h1></div>{authorized&&<button disabled={busy} onClick={logout} className="rounded-lg border border-white/15 px-4 py-2 text-sm">Lock</button>}</header>
   {!authorized?<form onSubmit={load} className="max-w-sm mx-auto border border-white/10 rounded-xl p-6 space-y-4 bg-white/5">
     <h2 className="font-semibold text-lg">Administrator access</h2>
     <p className="text-sm text-slate-400">Enter the private access code. No student account required.</p>
     <label className="block text-sm" htmlFor="admin-code">Access code</label>
     <input id="admin-code" type="password" required autoComplete="off" value={code} onChange={e=>setCode(e.target.value)} className="w-full bg-slate-900 border border-white/20 rounded-lg p-3" maxLength={256}/>
     <button disabled={busy} className="w-full rounded-lg bg-indigo-600 p-3 font-semibold disabled:opacity-50">{busy?"Checking...":"Open dashboard"}</button>
     {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
    </form>:<>
    <div className="flex flex-wrap justify-between items-center gap-3"><p className="text-sm text-slate-400">Cloudflare R2 · Testing environment</p><button onClick={()=>load()} disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy?"Refreshing...":"Refresh usage"}</button></div>
    {error&&<p role="alert" className="rounded-lg border border-rose-400/30 p-4 text-rose-300">{error} — usage unknown.</p>}
    {report&&<>
      <div className="grid gap-3 sm:grid-cols-3">
       <UsageCard label="Storage estimate" value={report.conservative.storageBytes} limit={report.ceilings.storageBytes} storage/>
       <UsageCard label="Class A requests" value={report.conservative.classA} limit={report.ceilings.classA}/>
       <UsageCard label="Class B requests" value={report.conservative.classB} limit={report.ceilings.classB}/>
      </div>
      <div className="rounded-lg border border-white/10 p-4 text-sm"><p className={report.warning?"text-rose-300 font-semibold":"text-emerald-300 font-semibold"}>{report.warning?"Safety ceiling reached — investigate usage":"Reported usage below safety ceilings"}</p><p className="mt-1 text-slate-400">Analytics only. Not a billing guarantee or current invoice.</p></div>
      <div className="grid gap-4 md:grid-cols-2">
       <section className="rounded-xl border border-white/10 p-5 space-y-4"><h2 className="font-semibold">Requests by category</h2><p className="text-xs text-slate-400">Rolling 30 days</p><Bars rows={[{label:"Class A",value:report.reported.classA},{label:"Class B",value:report.reported.classB},{label:"Unclassified",value:report.reported.unclassified}]} format={fmt}/></section>
       <section className="rounded-xl border border-white/10 p-5 space-y-4"><h2 className="font-semibold">Storage by bucket</h2><p className="text-xs text-slate-400">24-hour maxima, payload + metadata</p><Bars rows={report.buckets.map(b=>({label:b.name,value:b.payloadBytes+b.metadataBytes}))} format={bytes}/></section>
      </div>
      <section className="rounded-xl border border-white/10 p-5 space-y-4"><h2 className="font-semibold">Request breakdown</h2><Bars rows={[...report.operations].sort((a,b)=>b.requests-a.requests).map(o=>({label:o.action,value:o.requests}))} format={fmt}/></section>
      <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg border border-white/10 p-4"><p className="text-sm text-slate-400">Reported objects</p><p className="text-xl font-semibold">{fmt(report.reported.objects)}</p></div><div className="rounded-lg border border-white/10 p-4"><p className="text-sm text-slate-400">Pending multipart uploads</p><p className="text-xl font-semibold">{fmt(report.reported.pendingUploads)}</p></div></div>
      <p className="text-xs text-slate-400">Queried through {new Date(report.endDate).toLocaleString()}. Unknown request types count against both safety ceilings. Analytics may lag or be sampled.</p>
    </>}
    <AlignmentMonitor code={code} onUnauthorized={logout}/>
    <section className="rounded-xl border border-white/10 p-4 text-sm space-y-2"><p>Student R2 uploads: <strong>{process.env.NEXT_PUBLIC_STUDI_R2_FILES_ENABLED === "true" ? "Testing pilot configured" : "Not enabled"}</strong></p><p className="text-slate-400">Testing pilot: 3 MB per file, 20 MB per account, 100 MB total; lifetime limits of 500 write/delete and 2,000 read attempts. The pilot expires seven days after first upload. For immediate emergency shutdown revoke the bucket token; for future deployments set the pilot flag false.</p><a className="text-indigo-300 underline" href="https://dash.cloudflare.com/" target="_blank" rel="noreferrer">Cloudflare dashboard — actual billing</a></section>
   </>}
  </div>
 </main>
}
