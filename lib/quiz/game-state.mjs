// Pure gameplay transitions. A submitted question is immutable for this attempt.
const LEVELS=["Remember","Understand","Apply","Analyze","Evaluate","Create"]
export function createGameState(questions,totalSeconds,now){
 return {questions,totalSeconds,startedAt:now,deadline:now+totalSeconds*1000,index:0,remaining:totalSeconds,selected:{},records:{},openedAt:{0:now},points:0,streak:0,finished:false}
}
function clock(state,now){
 const remaining=Math.min(state.remaining,Math.max(0,Math.ceil((state.deadline-now)/1000)))
 if(remaining===state.remaining&&remaining>0)return state
 return {...state,remaining,finished:remaining===0}
}
function navigate(state,index,now){
 return {...state,index,openedAt:{...state.openedAt,[index]:state.openedAt[index]??now}}
}
export function gameReducer(previous,action){
 if(previous.finished)return previous
 const state=clock(previous,action.now)
 if(state.finished||action.type==="tick")return state
 // Ignore stale or repeated actions from a previous render/question.
 if(action.index!==state.index)return state
 const q=state.questions[state.index],record=state.records[state.index]
 if(action.type==="previous")return state.index>0?navigate(state,state.index-1,action.now):state
 if(action.type==="select"){
  if(record||!Number.isInteger(action.option)||action.option<0||action.option>=q.options.length)return state
  const old=state.selected[q.id]||[]
  const selected=q.type==="single"?[action.option]:old.includes(action.option)?old.filter(x=>x!==action.option):[...old,action.option]
  return {...state,selected:{...state.selected,[q.id]:selected}}
 }
 if(action.type!=="next"||action.review!==Boolean(record))return state
 if(record){
  if(state.index===state.questions.length-1)return {...state,finished:true}
  return navigate(state,state.index+1,action.now)
 }
 const answers=state.selected[q.id]||[]
 const correct=answers.length===q.correctAnswers.length&&answers.every(x=>q.correctAnswers.includes(x))
 const timeSpent=Math.max(0,Math.floor((action.now-state.openedAt[state.index])/1000))
 const streak=correct?state.streak+1:0
 const points=correct?state.points+Math.round(25*(timeSpent<=15?1.2:1)*streak):Math.floor(state.points/2)
 return {...state,points,streak,records:{...state.records,[state.index]:{questionId:q.id,isCorrect:correct,timeSpent}}}
}
export function summarizeGame(state){
 const cognitiveLevelStats=Object.fromEntries(LEVELS.map(l=>[l,{total:0,correct:0}]))
 let score=0
 // Every generated question contributes once, including unanswered questions on timeout.
 state.questions.forEach((q,index)=>{
  const correct=state.records[index]?.isCorrect===true
  if(correct)score++
  const level=q.cognitiveLevel
  if(LEVELS.includes(level)){cognitiveLevelStats[level].total++;if(correct)cognitiveLevelStats[level].correct++}
 })
 return {score,cognitiveLevelStats}
}
