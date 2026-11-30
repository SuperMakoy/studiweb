"use client"
import { useEffect,useRef,useState } from "react"
import { onAuthStateChanged,type User } from "firebase/auth"
import { auth } from "@/lib/firebase"

const cases=[
  ["class-a","Competing upload requests stop at Class A limit"],
  ["class-b","Competing read requests stop at Class B limit"],
  ["rate","Per-account request rate and next-minute allowance"],
  ["replay","Repeated request never receives new permission"],
  ["switches","Upload shutdown, then full shutdown"],
  ["expired","Expired usage information blocks operations"],
  ["unhealthy","Unhealthy meter blocks operations"],
  ["period","Unverified billing period blocks operations"],
] as const
type Check={name:string;pass:boolean;detail:string}
export default function OperationCheck(){
  const [user,setUser]=useState<User|null>(null)
  const [checks,setChecks]=useState<Check[]>([])
  const [message,setMessage]=useState("")
  const [busy,setBusy]=useState(false)
  const running=useRef(false)
  useEffect(()=>onAuthStateChanged(auth,setUser),[])
  async function run(){
    if(!user||running.current||process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!=="studi-testing")return
    running.current=true;setBusy(true);setChecks([]);setMessage("")
    const results:Check[]=[]
    const add=(name:string,pass:boolean,detail:string)=>{results.push({name,pass,detail});setChecks([...results])}
    try {
      const token=await user.getIdToken()
      async function call(scenario:string,credential:string){
        if(auth.currentUser?.uid!==user!.uid)throw new Error("Session changed")
        const r=await fetch("/api/storage-operation-check",{method:"POST",headers:{"Content-Type":"application/json",...(credential?{Authorization:"Bearer "+credential}:{})},
          body:JSON.stringify({scenario}),cache:"no-store",signal:AbortSignal.timeout(60000)})
        return {status:r.status,data:await r.json().catch(()=>null)}
      }
      const unauth=await call("class-a","")
      add("Unauthenticated request rejected",unauth.status===401&&typeof unauth.data?.error==="string","HTTP "+unauth.status)
      for(const [id,label] of cases){
        const r=await call(id,token)
        const pass=r.status===200&&r.data?.scenario===id&&r.data?.pass===true
        add(label,pass,Array.isArray(r.data?.outcomes)?r.data.outcomes.join(" / ")+" — A: "+r.data.classA+", B: "+r.data.classB:
          "HTTP "+r.status+" — "+(r.data?.error||"unexpected response"))
      }
      setMessage(results.length===9&&results.every(r=>r.pass)?"PASS — 9/9 operation and shutdown checks passed.":"REVIEW — "+results.filter(r=>r.pass).length+"/9 checks passed.")
    }catch(e){setMessage("REVIEW — "+(e instanceof Error?e.message:"Diagnostic failed"))}
    finally{running.current=false;setBusy(false)}
  }
  return <section className="space-y-3 border-t border-white/15 pt-6">
    <h2 className="text-xl font-bold">Operation and shutdown diagnostics</h2>
    <p className="text-sm text-slate-300">Test request counters and emergency stops using persistent synthetic records. No R2 requests or real administrator settings are changed.</p>
    {!user?<p>Sign in to your testing account first.</p>:<button type="button" disabled={busy} onClick={run} className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-semibold disabled:opacity-50">{busy?"Running operation tests...":"Run operation and shutdown checks"}</button>}
    <div aria-live="polite" className="space-y-2">{checks.map(r=><div key={r.name} className="rounded-lg border border-white/15 p-3"><div className="flex justify-between gap-2"><p>{r.name}</p><span className={r.pass?"text-emerald-300":"text-rose-300"}>{r.pass?"PASS":"REVIEW"}</span></div><p className="text-xs text-slate-400">{r.detail}</p></div>)}
    {message&&<p role="status" className="rounded-lg border border-white/15 p-3 font-semibold">{message}</p>}</div>
    <p className="text-xs text-slate-400">Test-only limits and fixed fixture clocks. Real R2 operations, global live counters, provider reconciliation and administrator authentication are not connected.</p>
  </section>
}
