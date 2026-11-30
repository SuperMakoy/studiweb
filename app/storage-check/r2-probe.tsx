"use client"
import { useEffect,useRef,useState } from "react"
import { onAuthStateChanged,type User } from "firebase/auth"
import { auth } from "@/lib/firebase"
export default function R2Probe(){
  const [user,setUser]=useState<User|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[ready,setReady]=useState(false)
  const running=useRef(false)
  useEffect(()=>onAuthStateChanged(auth,current=>{setUser(current);setReady(false);setMessage("")}),[])
  async function call(action:"status"|"run"){
    if(!user||running.current||process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!=="studi-testing")return
    if(action==="run"&&!ready)return
    running.current=true;setBusy(true);setMessage("")
    try{
      const token=await user.getIdToken()
      if(auth.currentUser?.uid!==user.uid)throw new Error("Session changed")
      const r=await fetch("/api/storage-r2-probe",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
        body:JSON.stringify({action}),cache:"no-store",signal:AbortSignal.timeout(60000)})
      const data=await r.json().catch(()=>null)
      if(!r.ok)throw new Error(data?.error||"HTTP "+r.status)
      if(action==="status"){
        setReady(data?.enabled===true)
        setMessage(data?.enabled===true?"Probe enabled for this account. No R2 request made.":"PASS — live probe disabled or not authorized. No R2 request made.")
      }else{
        setReady(false)
        setMessage(data?.pass===true?"PASS — R2 upload and read verified. "+data.bytes+" bytes, "+data.classA+" Class A attempt, "+data.classB+" Class B attempt. Probe stopped.":"REVIEW — probe result could not be verified.")
      }
    }catch(e){setReady(false);setMessage("REVIEW — "+(e instanceof Error?e.message:"Probe failed"))}
    finally{running.current=false;setBusy(false)}
  }
  return <section className="space-y-3 border-t border-white/15 pt-6">
    <h2 className="text-xl font-bold">Private R2 connection probe</h2>
    <p className="text-sm text-slate-300">Disabled by default. Only a designated testing account may run a single fixed text upload and read. No student uploads. The tiny test object is retained for dashboard verification.</p>
    {user?<><p className="text-sm text-slate-300">Your testing account UID (for administrator setup):</p><p className="break-all select-all font-mono text-sm">{user.uid}</p>
      <button type="button" disabled={busy} onClick={()=>call("status")} className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-semibold disabled:opacity-50">Check probe access (no R2 usage)</button>
      {ready&&<button type="button" disabled={busy} onClick={()=>call("run")} className="w-full rounded-lg bg-amber-700 px-4 py-3 font-semibold disabled:opacity-50">Run one-time R2 connection test</button>}
    </>:<p>Sign in to your testing account first.</p>}
    {message&&<p role="status" className="rounded-lg border border-white/15 p-3 font-semibold">{message}</p>}
    <p className="text-xs text-slate-400">The test uses actual R2 operations only when explicitly enabled and run. Failed or interrupted attempts consume the reservation; never reset it blindly. A successful probe is not a full live billing monitor.</p>
  </section>
}
