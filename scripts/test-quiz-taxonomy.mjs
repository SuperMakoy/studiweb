import assert from "node:assert/strict"
import {test} from "node:test"
import {LEVELS,DISTRIBUTIONS,getTaxonomyDistribution,buildTaxonomyInstructions,hasSupportedCognitiveLevels} from "../lib/quiz-taxonomy.mjs"

for(const difficulty of Object.keys(DISTRIBUTIONS))for(const n of [5,10,20])test(`${difficulty} / ${n}: exact length and valid rounding`,()=>{
  for(let seed=0;seed<100;seed++){
    let s=seed
    const d=getTaxonomyDistribution(difficulty,n,()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296))
    assert.deepEqual(Object.keys(d),LEVELS)
    assert.equal(Object.values(d).reduce((a,b)=>a+b,0),n)
    assert.ok(LEVELS.every((l,i)=>Number.isInteger(d[l])&&d[l]>=Math.floor(DISTRIBUTIONS[difficulty][i]*n/100)&&d[l]<=Math.ceil(DISTRIBUTIONS[difficulty][i]*n/100)))
  }
})
test("moderate 10 can allocate 4/3 or 3/4",()=>{
  assert.deepEqual(getTaxonomyDistribution("moderate",10,()=>0),{Remember:4,Understand:3,Apply:2,Analyze:1})
  let i=0
  assert.deepEqual(getTaxonomyDistribution("moderate",10,()=>1-(++i)/10),{Remember:3,Understand:4,Apply:2,Analyze:1})
})
test("zero targets explicit in prompt",()=>assert.match(buildTaxonomyInstructions(getTaxonomyDistribution("easy",10)),/0 question\(s\) at ANALYZE level/))
test("unsupported, absent labels and wrong lengths rejected",()=>{
  assert.ok(hasSupportedCognitiveLevels(Array.from({length:5},(_,i)=>({cognitiveLevel:LEVELS[i%4]})),5))
  for(const v of ["Evaluate","Create","Remembering",null,undefined,42])assert.equal(hasSupportedCognitiveLevels(Array.from({length:5},()=>({cognitiveLevel:v})),5),false)
  assert.equal(hasSupportedCognitiveLevels([{cognitiveLevel:"Remember"}],5),false)
  assert.equal(hasSupportedCognitiveLevels(null,5),false)
  assert.equal(hasSupportedCognitiveLevels(Array(5).fill(null),5),false)
})
