import "server-only"
import { BackendError, studentBackend } from "@/lib/server-firestore"
import { classifyQuestions } from "./service"
import { modelConfig } from "./model-package"
import { validateQuestions, applyPredictions, reservationDecision } from "./quiz-classification-rules.mjs"

type Backend = Awaited<ReturnType<typeof studentBackend>>

// Reserve before Groq or model retrieval. Shared, permanent pilot ceiling; failed attempts count.
export async function reserveQuizGeneration(backend: Backend) {
  modelConfig()
  const store=backend.quizClassifierStore()
  const day=new Date().toISOString().slice(0,10)
  const [global,student]=await Promise.all([store.get("global"),store.get(store.studentKey)])
  const next=reservationDecision(global?global.state:{count:0},student?student.state:{day,count:0},day)
  if(next.status==="global-limit")throw new BackendError(429,"STUDI classifier pilot limit reached; contact administrator")
  if(next.status==="student-limit")throw new BackendError(429,"Daily quiz generation limit reached; try again tomorrow (UTC)")
  if(next.status!=="admitted"||!next.global||!next.student)throw new BackendError(503,"Classifier usage ledger invalid")
  if(!await store.commit([{id:"global",state:next.global,version:global?.version??null},{id:store.studentKey,state:next.student,version:student?.version??null}]))
    throw new BackendError(409,"Quiz generation is busy; please try again")
}

export async function classifyGeneratedQuiz(questions:unknown,min:number,max=min) {
  if(!Array.isArray(questions)||!validateQuestions(questions,min,max))
    throw new BackendError(502,"Quiz AI returned invalid or incomplete questions; try again")
  const result=await classifyQuestions(questions.map(q=>q.question))
  const classified=applyPredictions(questions,result)
  return {
    questions:classified,
    classification:{
      version:result.version,
      modelSha256:result.modelSha256,
      source:"studi-classifier",
      warm:result.warm,
      elapsedMs:result.elapsedMs,
      inferenceMs:result.inferenceMs
    }
  }
}
