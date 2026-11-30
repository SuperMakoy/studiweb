"use client"
import { useEffect,useRef,useState } from "react"
import { onAuthStateChanged,type User } from "firebase/auth"
import { auth } from "@/lib/firebase"
const cases=[
  ["global","Shared storage limit"],["account","Student storage limit"],["a-budget","Upload operation limit"],
  ["rate","Request rate limit"],["replay","Duplicate request and file protection"],["read","File ownership and read limit"],
  ["remove","Safe storage release"],["mismatch","Incorrect file size triggers shutdown"],["stop","Upload and full shutdown"],["expired","Unverified usage blocks uploads"],
] as const
type Check={name:string;pass:boolean;detail:string}
export default function CombinedCheck(){
  const [user,setUser]=useState<User|null>(null),[busy,setBusy]=useState(false),[results,setResults]=useState<Check[]>([]),[message,setMessage]=useState("")
  const running=useRef(false)
  useEffect(()=>onAuthStateChanged(auth,setUser),[])
  async function run(){
    if(!user||running.current||process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!=="studi-testing")return
    running.current=true;setBusy(true);setResults([]);setMessage("")
    const rows:Check[]=[]
    const add=(name:string,pass:boolean,detail:string)=>{rows.push({name,pass,detail});setResults([...rows])}
    try{
      const token=await user.getIdToken()
      async function call(scenario:string,credential:string){
        if(auth.currentUser?.uid!==user!.uid)throw new Error("Session changed")
        const r=await fetch("/api/storage-combined-check",{method:"POST",headers:{"Content-Type":"application/json",...(credential?{Authorization:"Bearer "+credential}:{})},body:JSON.stringify({scenario}),cache:"no-store",signal:AbortSignal.timeout(60000)})
        return {status:r.status,data:await r.json().catch(()=>null)}
      }
      const unauth=await call("global","")
      add("Unauthenticated request rejected",unauth.status===401&&typeof unauth.data?.error==="string","HTTP "+unauth.status)
      for(const [id,label] of cases){
        const r=await call(id,token)
        add(label,r.status===200&&r.data?.scenario===id&&r.data?.pass===true,Array.isArray(r.data?.outcomes)?
          r.data.outcomes.join(" / ")+" — bytes: "+r.data.bytes+", A: "+r.data.classA+", B: "+r.data.classB:
          "HTTP "+r.status+" — "+(r.data?.error||"unexpected response"))
      }
      setMessage(rows.length===11&&rows.every(r=>r.pass)?"PASS — 11/11 combined storage checks passed.":"REVIEW — "+rows.filter(r=>r.pass).length+"/11 checks passed.")
    }catch(e){setMessage("REVIEW — "+(e instanceof Error?e.message:"Diagnostic failed"))}
    finally{running.current=false;setBusy(false)}
  }
  return <section className="space-y-3 border-t border-white/15 pt-6">
    <h2 className="text-xl font-bold">Combined storage safeguards</h2>
    <p className="text-sm text-slate-300">Real Firestore test records. Checks storage, requests, ownership and shutdown together. No R2 requests. Daily test records are reused.</p>
    {!user?<p>Sign in to your testing account first.</p>:<button type="button" disabled={busy} onClick={run} className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-semibold disabled:opacity-50">{busy?"Running combined checks...":"Run combined storage checks"}</button>}
    <div aria-live="polite" className="space-y-2">{results.map(r=><div key={r.name} className="rounded-lg border border-white/15 p-3"><div className="flex justify-between gap-2"><p>{r.name}</p><span className={r.pass?"text-emerald-300":"text-rose-300"}>{r.pass?"PASS":"REVIEW"}</span></div><p className="text-xs text-slate-400">{r.detail}</p></div>)}
    {message&&<p role="status" className="rounded-lg border border-white/15 p-3 font-semibold">{message}</p>}</div>
    <p className="text-xs text-slate-400">Synthetic provider confirmations only; not a live gateway. First run verifies reserved-file access; repeat runs retain state.</p>
  </section>
}
