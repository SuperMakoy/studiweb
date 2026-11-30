import "server-only"
import { BackendError } from "@/lib/server-firestore"

// Account-wide Analytics API; deliberately no S3 calls, bucket mutations,
// billing-cycle resets or upload permissions. Results may be sampled/delayed.
const QUERY = `query StudiR2Usage($accountTag: string!, $startDate: Time, $endDate: Time, $storageStart: Time) {
  viewer { accounts(filter: {accountTag: $accountTag}) {
    r2OperationsAdaptiveGroups(limit: 10000, filter: {datetime_geq: $startDate, datetime_leq: $endDate}) {
      sum { requests }
      dimensions { actionType }
    }
    r2StorageAdaptiveGroups(limit: 10000, filter: {datetime_geq: $storageStart, datetime_leq: $endDate}) {
      max { objectCount uploadCount payloadSize metadataSize }
      dimensions { bucketName }
    }
  } }
}`
const classA = new Set(["listbuckets","putbucket","listobjects","listobjectsv2","putobject","copyobject","completemultipartupload","createmultipartupload","lifecyclestoragetiertransition","listmultipartuploads","uploadpart","uploadpartcopy","listparts","putbucketencryption","putbucketcors","putbucketlifecycleconfiguration"])
const classB = new Set(["headbucket","headobject","getobject","usagesummary","getbucketencryption","getbucketlocation","getbucketcors","getbucketlifecycleconfiguration"])
const n = (value: unknown) => {
  if(typeof value!=="number"||!Number.isFinite(value)||value<0||value>Number.MAX_SAFE_INTEGER)
    throw new BackendError(502,"Cloudflare returned an invalid analytics count")
  return Math.ceil(value)
}
const add=(a:number,b:number)=>n(a+b)
export async function readAccountUsage(){
  const account=process.env.R2_ACCOUNT_ID?.trim()||""
  const token=process.env.CLOUDFLARE_R2_ANALYTICS_TOKEN?.trim()||""
  if(!/^[a-f0-9]{32}$/i.test(account)||!token)throw new BackendError(503,"Read-only analytics token not configured")
  const now=Date.now(),endDate=new Date(now).toISOString(),startDate=new Date(now-30*86400000).toISOString(),
    storageStart=new Date(now-86400000).toISOString()
  const response=await fetch("https://api.cloudflare.com/client/v4/graphql",{
    method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
    body:JSON.stringify({query:QUERY,variables:{accountTag:account,startDate,endDate,storageStart}}),
    cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)
  })
  if(!response.ok)throw new BackendError(502,"Cloudflare analytics returned HTTP "+response.status)
  const body=await response.json()
  if(body?.errors?.length)throw new BackendError(502,"Cloudflare rejected the analytics query; check token permissions and dataset access")
  const accounts=body?.data?.viewer?.accounts
  if(!Array.isArray(accounts)||accounts.length!==1)throw new BackendError(502,"Cloudflare account analytics unavailable")
  const ops=accounts[0]?.r2OperationsAdaptiveGroups, storage=accounts[0]?.r2StorageAdaptiveGroups
  if(!Array.isArray(ops)||ops.length>=10000||!Array.isArray(storage)||storage.length===0||storage.length>=10000)
    throw new BackendError(502,"Cloudflare analytics incomplete or unavailable")
  let a=0,b=0,other=0,total=0,payload=0,metadata=0,objects=0,pending=0
  const operations:{action:string;requests:number;category:string}[]=[]
  const seen=new Set<string>()
  for(const row of ops){
    const action=row?.dimensions?.actionType
    if(typeof action!=="string"||!action||action.length>128||seen.has(action))throw new BackendError(502,"Unexpected operation group")
    seen.add(action)
    const requests=n(row?.sum?.requests),normalized=action.toLowerCase().replace(/[^a-z0-9]/g,"")
    let category="Unclassified"
    if(classA.has(normalized)){a=add(a,requests);category="Class A"}
    else if(classB.has(normalized)){b=add(b,requests);category="Class B"}
    else {other=add(other,requests)}
    total=add(total,requests)
    operations.push({action,requests,category})
  }
  const buckets:{name:string;payloadBytes:number;metadataBytes:number;objects:number;pendingUploads:number}[]=[]
  seen.clear()
  for(const row of storage){
    const name=row?.dimensions?.bucketName
    if(typeof name!=="string"||!name||name.length>256||seen.has(name))throw new BackendError(502,"Unexpected storage group")
    seen.add(name)
    const p=n(row?.max?.payloadSize),m=n(row?.max?.metadataSize),o=n(row?.max?.objectCount),u=n(row?.max?.uploadCount)
    payload=add(payload,p);metadata=add(metadata,m);objects=add(objects,o);pending=add(pending,u)
    buckets.push({name,payloadBytes:p,metadataBytes:m,objects:o,pendingUploads:u})
  }
  // Unknown operations are charged to BOTH estimates, even if actually free.
  // This guards against taxonomy changes but cannot compensate for reporting lag.
  const aEstimate=add(a,other),bEstimate=add(b,other),storageEstimate=add(payload,metadata)
  return {startDate,endDate,storageStart,reported:{classA:a,classB:b,unclassified:other,total,payloadBytes:payload,metadataBytes:metadata,objects,pendingUploads:pending},
    conservative:{classA:aEstimate,classB:bEstimate,storageBytes:storageEstimate},
    ceilings:{classA:800000,classB:8000000,storageBytes:8000000000},
    warning:aEstimate>=800000||bEstimate>=8000000||storageEstimate>=8000000000,
    operations,buckets,authorizesStorage:false}
}
