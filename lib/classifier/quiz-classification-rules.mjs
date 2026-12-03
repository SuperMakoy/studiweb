// Pure classification and admission rules; no external calls.
const SHORT=["Remember","Understand","Apply","Analyze"]
const FULL=["Remembering","Understanding","Applying","Analyzing"]
const LIMITS=Object.freeze({"lifetime":100,"studentDaily":10})
function validateQuestions(questions,min,max=min){
  if(!Array.isArray(questions)||questions.length<min||questions.length>max)return false
  return questions.every(q=>q&&typeof q==="object"&&typeof q.question==="string"&&q.question.trim().length>0&&q.question.length<=4000&&SHORT.includes(q.cognitiveLevel)&&Array.isArray(q.options)&&q.options.length===4&&q.options.every(o=>typeof o==="string"&&o.trim().length>0&&o.length<=2000)&&Array.isArray(q.correctAnswers)&&q.correctAnswers.length>=1&&q.correctAnswers.length<=4&&q.correctAnswers.every(a=>Number.isInteger(a)&&a>=0&&a<4)&&new Set(q.correctAnswers).size===q.correctAnswers.length&&((q.type==="single"&&q.correctAnswers.length===1)||(q.type==="multiple"&&q.correctAnswers.length>=2))&&(q.explanation===undefined||(typeof q.explanation==="string"&&q.explanation.length<=4000)))
}
// Active file-based generation requires substantive, nonempty feedback; legacy records remain readable.
function hasQuizExplanations(questions,expectedCount){
  return Array.isArray(questions)&&questions.length===expectedCount&&questions.every(q=>{
    if(!q||typeof q.explanation!=="string")return false
    const value=q.explanation.trim()
    return value.length>0&&value.length<=4000&&!/^(?:no explanation(?: provided| available)?|n\/?a|none|null|undefined)[.!]?$/i.test(value)
  })
}
function shuffleQuestionOptions(question,random=Math.random){
  const order=question.options.map((_,i)=>i)
  for(let i=order.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1))
    ;[order[i],order[j]]=[order[j],order[i]]
  }
  return {...question,options:order.map(i=>question.options[i]),correctAnswers:question.correctAnswers.map(i=>order.indexOf(i)).sort((a,b)=>a-b)}
}
function applyPredictions(questions,result){
  if(!validateQuestions(questions,1,20)||!result||typeof result.version!=="string"||!/^[A-Za-z0-9_-]{1,64}$/.test(result.version)||typeof result.modelSha256!=="string"||!/^[a-f0-9]{64}$/.test(result.modelSha256)||!Array.isArray(result.predictions)||result.predictions.length!==questions.length)throw new Error("Invalid classifier result")
  return questions.map((q,i)=>{
    const p=result.predictions[i],idx=FULL.indexOf(p?.label)
    if(idx<0||typeof p.score!=="number"||!Number.isFinite(p.score)||p.score<0||p.score>1)throw new Error("Invalid classifier prediction")
    const final=SHORT[idx]
    return {...shuffleQuestionOptions({id:i+1,question:q.question,options:q.options,correctAnswers:q.correctAnswers,type:q.type}),...(q.explanation===undefined?{}:{explanation:q.explanation}),intendedCognitiveLevel:q.cognitiveLevel,cognitiveLevel:final,classifierScore:Math.round(p.score*1000000)/1000000,cognitiveAlignment:q.cognitiveLevel===final}
  })
}
function reservationDecision(globalState,userState,day){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return {status:"invalid"}
  if(!globalState||!Number.isSafeInteger(globalState.count)||globalState.count<0||!userState||!Number.isSafeInteger(userState.count)||userState.count<0||typeof userState.day!=="string"||!(/^\d{4}-\d{2}-\d{2}$/.test(userState.day))||userState.day>day)return {status:"invalid"}
  const used=userState.day===day?userState.count:0
  if(globalState.count>=LIMITS.lifetime)return {status:"global-limit"}
  if(used>=LIMITS.studentDaily)return {status:"student-limit"}
  return {status:"admitted",global:{count:globalState.count+1},student:{day,count:used+1}}
}
export {validateQuestions,applyPredictions,reservationDecision,LIMITS,shuffleQuestionOptions,hasQuizExplanations}
