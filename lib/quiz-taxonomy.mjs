// Four-level STUDI generation contract. Historical quiz labels remain readable elsewhere.
const LEVELS=Object.freeze(["Remember","Understand","Apply","Analyze"])
const DISTRIBUTIONS=Object.freeze({easy:Object.freeze([50,30,20,0]),moderate:Object.freeze([35,35,20,10]),hard:Object.freeze([20,20,30,30])})

// Integer largest-remainder allocation; ties receive independent random priorities.
function getTaxonomyDistribution(difficulty,totalQuestions,random=Math.random) {
  if(!Object.hasOwn(DISTRIBUTIONS,difficulty)||![5,10,20].includes(totalQuestions))throw new RangeError("Invalid quiz options")
  const percentages=DISTRIBUTIONS[difficulty]
  const rows=LEVELS.map((level,i)=>{
    const units=percentages[i]*totalQuestions
    return {level,count:Math.floor(units/100),remainder:units%100,tie:random(),index:i}
  })
  const remaining=totalQuestions-rows.reduce((sum,row)=>sum+row.count,0)
  const order=[...rows].sort((a,b)=>b.remainder-a.remainder||a.tie-b.tie||a.index-b.index)
  for(let i=0;i<remaining;i++)order[i].count++
  return Object.fromEntries(rows.map(row=>[row.level,row.count]))
}

function buildTaxonomyInstructions(distribution) {
  return LEVELS.map(level=>`- ${distribution[level]} question(s) at ${level.toUpperCase()} level`).join("\n")
}

// Check returned Groq labels without silently substituting a different label.
function hasSupportedCognitiveLevels(questions,min,max=min) {
  return Array.isArray(questions)&&questions.length>=min&&questions.length<=max&&
    questions.every(q=>q!==null&&typeof q==="object"&&LEVELS.includes(q.cognitiveLevel))
}

export { LEVELS, DISTRIBUTIONS, getTaxonomyDistribution, buildTaxonomyInstructions, hasSupportedCognitiveLevels }
