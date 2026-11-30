"use client"
import {useEffect,useRef,useState} from "react"
import {onAuthStateChanged,type User} from "firebase/auth"
import {auth} from "@/lib/firebase"
type Report={
  startDate:string;endDate:string;storageStart:string;
  reported:{classA:number;classB:number;unclassified:number;total:number;payloadBytes:number;metadataBytes:number;objects:number;pendingUploads:number};
  conservative:{classA:number;classB:number;storageBytes:number};
  ceilings:{classA:number;classB:number;storageBytes:number};warning:boolean;
  operations:{action:string;requests:number;category:string}[];
  buckets:{name:string;payloadBytes:number;metadataBytes:number;objects:number;pendingUploads:number}[];
  authorizesStorage:false
}
const fmt=(n:number)=>n.toLocaleString()
export default function UsageMonitor(){
  const [user,setUser]=useState<User|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[report,setReport]=useState<Report|null>(null)
  const running=useRef(false)
  useEffect(()=>onAuthStateChanged(auth,u=>{setUser(u);setReport(null);setMessage("")}),[])
  async function run(){
    if(!user||running.current||process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!=="studi-testing")return
    running.current=true;setBusy(true);setReport(null);setMessage("")
    try{
      const token=await user.getIdToken()
      if(auth.currentUser?.uid!==user.uid)throw new Error("Session changed")
      const r=await fetch("/api/storage-usage-check",{method:"POST",headers:{Authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(60000)})
      const data=await r.json().catch(()=>null)
      if(auth.currentUser?.uid!==user.uid)return
      if(!r.ok||data?.authorizesStorage!==false)throw new Error(data?.error||"HTTP "+r.status)
      setReport(data)
      setMessage("PASS — account-wide analytics received. Uploads remain disabled.")
    }catch(e){setMessage("REVIEW — "+(e instanceof Error?e.message:"Analytics unavailable"))}
    finally{running.current=false;setBusy(false)}
  }
  return <section className="space-y-3 border-t border-white/15 pt-6">
    <h2 className="text-xl font-bold">Cloudflare usage monitor</h2>
    <p className="text-sm text-slate-300">Read-only account-wide analytics. Operation totals cover the last 30 days; storage uses the sum of per-bucket maximum values in the last 24 hours. Not an invoice or a live billing cap.</p>
    {user?<button type="button" disabled={busy} onClick={run} className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-semibold disabled:opacity-50">{busy?"Reading analytics...":"Check Cloudflare usage"}</button>:<p>Sign in to your testing account first.</p>}
    {message&&<p role="status" className="rounded-lg border border-white/15 p-3 font-semibold">{message}</p>}
    {report&&<div className="space-y-3">
      <p className="text-xs text-slate-400">Operations: {report.startDate} to {report.endDate}</p>
      {report.warning&&<p className="text-amber-300 font-semibold">WARNING — a proposed account-wide ceiling has been reached.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
        <div className="rounded-lg border border-white/15 p-3"><p>Class A estimate</p><p className="font-semibold">{fmt(report.conservative.classA)} / {fmt(report.ceilings.classA)}</p></div>
        <div className="rounded-lg border border-white/15 p-3"><p>Class B estimate</p><p className="font-semibold">{fmt(report.conservative.classB)} / {fmt(report.ceilings.classB)}</p></div>
        <div className="rounded-lg border border-white/15 p-3"><p>Storage estimate</p><p className="font-semibold">{fmt(report.conservative.storageBytes)} / {fmt(report.ceilings.storageBytes)} B</p></div>
      </div>
      <p className="text-sm">Unclassified requests: {fmt(report.reported.unclassified)} (included in both estimates). Pending multipart uploads: {fmt(report.reported.pendingUploads)}.</p>
      <p className="font-semibold">Reported operation groups</p>
      {report.operations.map(o=><p key={o.action} className="text-sm break-all">{o.action}: {fmt(o.requests)} ({o.category})</p>)}
      <p className="font-semibold">Reported buckets (24-hour maxima)</p>
      {report.buckets.map(b=><p key={b.name} className="text-sm break-all">{b.name}: {fmt(b.payloadBytes)} payload bytes, {fmt(b.metadataBytes)} metadata bytes, {fmt(b.objects)} objects</p>)}
    </div>}
    <p className="text-xs text-slate-400">Analytics may lag or be sampled. Unknown operations count against both estimates. A successful report never authorizes storage; no S3 requests, automated polling, or live policy changes are made here.</p>
  </section>
}
