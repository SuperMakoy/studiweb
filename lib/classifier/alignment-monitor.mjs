import {createHash} from "node:crypto"
export const ALIGNMENT_PATH="quizAlignmentMonitor/v1"
export const LEVELS=["Remember","Understand","Apply","Analyze"]
export const DIFFICULTIES=["easy","moderate","hard"]
const validCount=n=>Number.isSafeInteger(n)&&n>=0
const sum=xs=>xs.reduce((a,b)=>a+b,0)
function identity(c){
 if(!c||c.source!=="studi-classifier"||typeof c.version!=="string"||!/^[A-Za-z0-9_-]{1,64}$/.test(c.version)||typeof c.modelSha256!=="string"||!/^[a-f0-9]{64}$/.test(c.modelSha256)||typeof c.groqModel!=="string"||!c.groqModel.trim()||c.groqModel.length>200)throw Error("Invalid alignment identity")
 return {version:c.version,modelSha256:c.modelSha256,groqModel:c.groqModel}
}
function keyFor(id){return "m_"+createHash("sha256").update(JSON.stringify(id)).digest("hex")}
export function alignmentWrite(database,input){
 const {difficulty,questions,classification}=input
 if(!DIFFICULTIES.includes(difficulty)||!Array.isArray(questions)||![5,10,20].includes(questions.length))throw Error("Invalid alignment quiz")
 const id=identity(classification),target=classification.requestedDistribution
 if(!target||Object.keys(target).length!==4||!LEVELS.every(l=>validCount(target[l]))||sum(LEVELS.map(l=>target[l]))!==questions.length)throw Error("Invalid requested distribution")
 const increments={quizzes:1}
 for(const l of LEVELS)if(target[l])increments["req_"+l]=target[l]
 for(const q of questions){
  if(!q||!LEVELS.includes(q.intendedCognitiveLevel)||!LEVELS.includes(q.cognitiveLevel)||q.cognitiveAlignment!==(q.intendedCognitiveLevel===q.cognitiveLevel))throw Error("Invalid alignment question")
  const cell=q.intendedCognitiveLevel+"_"+q.cognitiveLevel
  increments[cell]=(increments[cell]||0)+1
 }
 const key=keyFor(id),idField=key+"_identity"
 return {update:{name:database+"/"+ALIGNMENT_PATH,fields:{schemaVersion:{integerValue:"1"},[idField]:{stringValue:JSON.stringify(id)}}},updateMask:{fieldPaths:["schemaVersion",idField]},updateTransforms:Object.entries(increments).map(([k,n])=>({fieldPath:key+"_"+difficulty+"_"+k,increment:{integerValue:String(n)}}))}
}
function empty(){return {quizzes:0,total:0,matched:0,matrix:LEVELS.map(()=>LEVELS.map(()=>0)),requested:LEVELS.map(()=>0),intended:LEVELS.map(()=>0),actual:LEVELS.map(()=>0)}}
function merge(a,b){
 a.quizzes+=b.quizzes;a.total+=b.total;a.matched+=b.matched
 for(let i=0;i<4;i++){a.requested[i]+=b.requested[i];a.intended[i]+=b.intended[i];a.actual[i]+=b.actual[i];for(let j=0;j<4;j++)a.matrix[i][j]+=b.matrix[i][j]}
}
export function alignmentReport(fields){
 const total=empty(),byDifficulty=Object.fromEntries(DIFFICULTIES.map(d=>[d,empty()])),models=[]
 if(fields===null)return {total,byDifficulty,models}
 const read=k=>{
  if(!Object.hasOwn(fields,k))return 0
  const v=fields[k]?.integerValue
  if(typeof v!=="string"||!/^[0-9]+$/.test(v)||!validCount(Number(v)))throw Error("Invalid alignment counter")
  return Number(v)
 }
 if(!fields||read("schemaVersion")!==1)throw Error("Invalid alignment schema")
 const known=new Set(["schemaVersion"])
 const ids=Object.keys(fields).filter(k=>/^m_[a-f0-9]{64}_identity$/.test(k))
 if(!ids.length||ids.length>100)throw Error("Invalid alignment model count")
 for(const idField of ids){
  const id=identity({...JSON.parse(fields[idField].stringValue),source:"studi-classifier"})
  const key=keyFor(id)
  if(idField!==key+"_identity")throw Error("Invalid model key")
  known.add(idField)
  const modelTotal=empty()
  for(const d of DIFFICULTIES){
   const p=key+"_"+d+"_",readCounter=k=>{known.add(p+k);return read(p+k)}
   const s=empty();s.quizzes=readCounter("quizzes")
   for(let i=0;i<4;i++){
    s.requested[i]=readCounter("req_"+LEVELS[i])
    for(let j=0;j<4;j++){
     const n=readCounter(LEVELS[i]+"_"+LEVELS[j])
     s.matrix[i][j]=n;s.intended[i]+=n;s.actual[j]+=n;s.total+=n
     if(i===j)s.matched+=n
    }
   }
   if(sum(s.requested)!==s.total||s.total<5*s.quizzes||s.total>20*s.quizzes)throw Error("Inconsistent alignment totals")
   merge(modelTotal,s);merge(byDifficulty[d],s);merge(total,s)
  }
  if(!modelTotal.quizzes)throw Error("Empty model counter")
  models.push({...id,...modelTotal})
 }
 if(total.quizzes>100||Object.keys(fields).some(k=>!known.has(k)))throw Error("Invalid alignment ledger")
 return {total,byDifficulty,models}
}
