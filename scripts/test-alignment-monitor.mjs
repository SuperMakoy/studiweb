import {alignmentWrite,alignmentReport} from "../lib/classifier/alignment-monitor.mjs"
const fields={},levels=["Remember","Understand","Apply","Analyze"],matrix=levels.map(()=>levels.map(()=>0))
let n=0,m=0,checks=0
const check=v=>{if(!v)throw Error("Alignment test failed");checks++}
check(alignmentReport(null).total.total===0)
for(let k=0;k<100;k++){
 const length=[5,10,20][k%3],difficulty=["easy","moderate","hard"][k%3],requestedDistribution={Remember:0,Understand:0,Apply:0,Analyze:0}
 const questions=Array.from({length},(_,i)=>{const a=(k+i)%4,b=(k+3*i)%4;requestedDistribution[levels[a]]++;n++;m+=Number(a===b);matrix[a][b]++;return {intendedCognitiveLevel:levels[a],cognitiveLevel:levels[b],cognitiveAlignment:a===b}})
 const w=alignmentWrite("db",{difficulty,questions,classification:{source:"studi-classifier",version:"v2a-uint8",modelSha256:String(k%3).repeat(64),groqModel:"openai/gpt-oss-120b",requestedDistribution}})
 check(w.update.name==="db/quizAlignmentMonitor/v1"&&w.updateMask.fieldPaths.length===2)
 Object.assign(fields,w.update.fields)
 for(const t of w.updateTransforms)fields[t.fieldPath]={integerValue:String(Number(fields[t.fieldPath]?.integerValue||0)+Number(t.increment.integerValue))}
 const report=alignmentReport(fields)
 check(report.total.quizzes===k+1);check(report.total.total===n);check(report.total.matched===m);check(JSON.stringify(report.total.matrix)===JSON.stringify(matrix));check(report.total.requested.reduce((a,b)=>a+b,0)===n)
}
const report=alignmentReport(fields)
check(report.models.length===3);check(Object.values(report.byDifficulty).reduce((a,b)=>a+b.quizzes,0)===100)
for(const bad of [{...fields,unknown:{integerValue:"1"}},{...fields,schemaVersion:{integerValue:"2"}}]){let rejected=false;try{alignmentReport(bad)}catch{rejected=true}check(rejected)}

console.log(checks,"alignment checks passed")
