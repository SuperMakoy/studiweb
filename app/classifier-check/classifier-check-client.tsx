"use client"
import {useEffect,useRef,useState} from "react"
import {onAuthStateChanged,type User} from "firebase/auth"
import {auth} from "@/lib/firebase"
export default function ClassifierCheck(){
  const [user,setUser]=useState<User|null>(null),[busy,setBusy]=useState(false),[result,setResult]=useState("")
  const running=useRef(false)
  useEffect(()=>onAuthStateChanged(auth,u=>{setUser(u);setResult("")}),[])
  async function run(){
    if(!user||running.current)return
    running.current=true;setBusy(true);setResult("")
    try{
      const token=await user.getIdToken()
      if(auth.currentUser?.uid!==user.uid)throw new Error("Session changed")
      const r=await fetch("/api/classifier-check",{method:"POST",headers:{Authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(100000)})
      const data=await r.json()
      if(!r.ok)throw new Error(data?.error||"HTTP "+r.status)
      setResult(JSON.stringify(data,null,2))
    }catch(e){setResult("REVIEW — "+(e instanceof Error?e.message:"Probe failed"))}
    finally{running.current=false;setBusy(false)}
  }
  return <main className="mx-auto max-w-3xl space-y-5 p-6">
    <h1 className="text-2xl font-bold">STUDI classifier deployment check</h1>
    <p>Designated testing account only. Runs 20 fixed validation questions (five per cognitive level) against the verified v2a-uint8 model. Pass refers to agreement with the Colab reference, not perfect classification accuracy. No quiz or file changes. Each attempt consumes one of ten permanent pilot reservations.</p>
    {user?<button className="rounded-md bg-indigo-700 px-4 py-3 font-semibold text-white disabled:opacity-50" disabled={busy} onClick={run}>{busy?"Running CPU inference…":"Run 20-question parity check"}</button>:<p>Sign in to your testing account first, then return here.</p>}
    {result&&<pre className="overflow-auto whitespace-pre-wrap break-words rounded-md border p-4 text-sm" role="status">{result}</pre>}
  </main>
}
