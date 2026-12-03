import assert from "node:assert/strict"
import {test} from "node:test"
import {validateQuestions,applyPredictions,reservationDecision,LIMITS} from "../lib/classifier/quiz-classification-rules.mjs"
const short=["Remember","Understand","Apply","Analyze"],full=["Remembering","Understanding","Applying","Analyzing"]
const q=short.map((c,i)=>({id:90,question:"Question "+i,options:["A","B","C","D"],correctAnswers:[0],type:"single",cognitiveLevel:c,classifierScore:99,intendedCognitiveLevel:"Create",extra:"untrusted"}))
const result={version:"v2a-uint8",modelSha256:"a".repeat(64),predictions:full.map((label,i)=>({label:full[(i+1)%4],score:.83}))}
test("classifier authoritative; source labels preserved; untrusted metadata discarded",()=>{
 const out=applyPredictions(q,result)
 out.forEach((x,i)=>{assert.equal(x.cognitiveLevel,short[(i+1)%4]);assert.equal(x.intendedCognitiveLevel,short[i]);assert.equal(x.cognitiveAlignment,false);assert.equal(x.classifierScore,.83);assert.equal(x.id,i+1);assert.ok(!("extra" in x))})
 assert.ok(applyPredictions(q,{...result,predictions:full.map(label=>({label,score:.9}))}).every(x=>x.cognitiveAlignment))
})
test("invalid questions and predictions rejected",()=>{
 for(const bad of [{question:""},{cognitiveLevel:"Create"},{options:["A"]},{correctAnswers:[4]},{correctAnswers:[0,0]},{type:"multiple"},{explanation:12}])assert.equal(validateQuestions([{...q[0],...bad}],1),false)
 for(const p of [{label:"Creating",score:.9},{label:"Applying",score:NaN},{label:"Applying",score:1.1}])assert.throws(()=>applyPredictions([q[0]],{...result,predictions:[p]}))
 assert.throws(()=>applyPredictions(q,{...result,predictions:[]}))
})
test("permanent global ceiling and UTC daily student ceiling",()=>{
 const day="2026-12-04"
 for(let i=0;i<=LIMITS.lifetime;i++)for(let j=0;j<=LIMITS.studentDaily;j++){
  const d=reservationDecision({count:i},{day,count:j},day)
  assert.equal(d.status,i>=LIMITS.lifetime?"global-limit":j>=LIMITS.studentDaily?"student-limit":"admitted")
  if(d.status==="admitted"){assert.equal(d.global.count,i+1);assert.equal(d.student.count,j+1)}
 }
 assert.equal(reservationDecision({count:8},{day:"2026-12-03",count:10},day).student.count,1)
 assert.equal(reservationDecision({count:8},{day:"2026-12-05",count:1},day).status,"invalid")
 assert.equal(reservationDecision({count:-1},{day,count:0},day).status,"invalid")
})
