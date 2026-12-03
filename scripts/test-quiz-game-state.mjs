import {createGameState,gameReducer,summarizeGame} from "../lib/quiz/game-state.mjs"
const levels=["Remember","Understand","Apply","Analyze"]
const q=Array.from({length:10},(_,i)=>({id:i+1,options:["a","b","c","d"],correctAnswers:i===1?[1,3]:[0],type:i===1?"multiple":"single",cognitiveLevel:levels[i%4]}))
let checks=0
const check=(v,m)=>{if(!v)throw Error(m);checks++}
for(const length of [5,10,20]){
 const questions=Array.from({length},(_,i)=>({...q[i%10],id:i+1}))
 let s=createGameState(questions,120,0)
 const send=(type,now,extras={})=>{s=gameReducer(s,{type,index:s.index,now,...extras})}
 for(let i=0;i<length;i++){
  for(const option of questions[i].correctAnswers)send("select",1000+i*1000,{option})
  send("next",1000+i*1000,{review:false})
  const points=s.points,streak=s.streak,record=s.records[i],chosen=s.selected[questions[i].id]
  send("next",1000+i*1000,{review:false}) // duplicate click from stale render
  send("select",1000+i*1000,{option:2}) // cannot alter submitted answer
  check(s.points===points&&s.streak===streak&&s.records[i]===record&&s.selected[questions[i].id]===chosen,"submitted answer immutable")
  if(i>0){
   send("previous",1000+i*1000)
   check(s.index===i-1&&s.records[s.index].isCorrect,"review previous answer")
   send("next",1000+i*1000,{review:true})
   check(s.index===i&&s.points===points&&s.streak===streak&&Object.keys(s.records).length===i+1,"review never scores again")
  }
  send("next",1000+i*1000,{review:true})
 }
 const summary=summarizeGame(s)
 check(s.finished&&summary.score===length,"full score")
 check(Object.values(summary.cognitiveLevelStats).reduce((sum,x)=>sum+x.total,0)===length,"exact question count")
 check(Object.values(summary.cognitiveLevelStats).reduce((sum,x)=>sum+x.correct,0)===length,"exact correct count")
 check(gameReducer(s,{type:"next",index:s.index,review:true,now:99999})===s,"finished state immutable")
}
let s=createGameState(q,10,0)
s=gameReducer(s,{type:"select",index:0,option:0,now:500})
s=gameReducer(s,{type:"next",index:0,review:false,now:1000})
check(s.points===30&&s.streak===1,"speed bonus")
s=gameReducer(s,{type:"next",index:0,review:true,now:2000})
s=gameReducer(s,{type:"next",index:1,review:false,now:3000})
check(s.points===15&&s.streak===0,"incorrect answer penalty")
s=gameReducer(s,{type:"tick",now:10000})
check(s.finished&&s.remaining===0,"timeout")
const summary=summarizeGame(s)
check(summary.score===1&&Object.values(summary.cognitiveLevelStats).reduce((a,b)=>a+b.total,0)===10,"timeout includes unanswered questions")
check(gameReducer(s,{type:"select",index:1,option:1,now:11000})===s,"no input after timeout")
let t=createGameState(q,100,0)
t=gameReducer(t,{type:"select",index:0,option:0,now:1000})
t=gameReducer(t,{type:"next",index:0,review:false,now:16000})
check(t.points===25,"normal speed points")
t=gameReducer(t,{type:"next",index:0,review:true,now:17000})
t=gameReducer(t,{type:"select",index:1,option:1,now:18000})
t=gameReducer(t,{type:"previous",index:1,now:19000})
t=gameReducer(t,{type:"next",index:0,review:true,now:20000})
check(t.selected[2].join()==="1"&&!t.records[1],"unsubmitted draft retained")
t=gameReducer(t,{type:"select",index:1,option:3,now:21000})
t=gameReducer(t,{type:"next",index:1,review:false,now:22000})
check(t.records[1].isCorrect&&t.streak===2&&t.points===85,"multiple answer and streak")

console.log(checks,"gameplay checks passed")
