import assert from "node:assert/strict"
import {test} from "node:test"
import {shuffleQuestionOptions} from "../lib/classifier/quiz-classification-rules.mjs"
test("all options and correct answer meanings preserved for single and multiple answer questions",()=>{
 for(let seed=0;seed<200;seed++){
  let state=seed
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
  for(const correctAnswers of [[0],[1],[2],[3],[0,2],[1,2,3]]){
   const q={id:1,options:["A","B","C","D"],correctAnswers,cognitiveLevel:"Apply"}
   const out=shuffleQuestionOptions(q,random)
   assert.deepEqual(out.options.slice().sort(),["A","B","C","D"])
   assert.deepEqual(out.correctAnswers.map(i=>out.options[i]).sort(),correctAnswers.map(i=>q.options[i]).sort())
   assert.deepEqual(q.options,["A","B","C","D"])
   assert.equal(out.cognitiveLevel,"Apply")
  }
 }
})
