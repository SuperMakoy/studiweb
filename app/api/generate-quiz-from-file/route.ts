// API route to generate quiz from uploaded file
import { type NextRequest, NextResponse } from "next/server"
import { BackendError, isDocumentId, studentBackend } from "@/lib/server-firestore"

export const runtime = "nodejs"
import { extractFileContent } from "@/lib/file-extraction-service"
import { getTaxonomyDistribution, buildTaxonomyInstructions } from "@/lib/quiz-taxonomy.mjs"

import { reserveQuizGeneration, classifyGeneratedQuiz } from "@/lib/classifier/quiz-integration"
import { hasQuizExplanations } from "@/lib/classifier/quiz-classification-rules.mjs"
export const maxDuration = 90

// Attempt to repair truncated JSON
function repairJSON(text: string): string {
  let json = text.trim()
  
  // Remove markdown code blocks if present
  const codeBlockMatch = json.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (codeBlockMatch) {
    json = codeBlockMatch[1].trim()
  }
  
  // Find the start of JSON
  const startIndex = json.indexOf('{')
  if (startIndex === -1) return json
  json = json.substring(startIndex)
  
  // Count brackets to check if JSON is complete
  let braceCount = 0
  let bracketCount = 0
  let inString = false
  let lastChar = ''
  
  for (const char of json) {
    if (char === '"' && lastChar !== '\\') {
      inString = !inString
    }
    if (!inString) {
      if (char === '{') braceCount++
      if (char === '}') braceCount--
      if (char === '[') bracketCount++
      if (char === ']') bracketCount--
    }
    lastChar = char
  }
  
  // If truncated, try to close it properly
  if (braceCount > 0 || bracketCount > 0) {
    // Remove incomplete last question if present
    const lastQuestionStart = json.lastIndexOf('{"id":')
    if (lastQuestionStart > 0) {
      const beforeLastQuestion = json.substring(0, lastQuestionStart)
      // Check if the question before is complete
      if (beforeLastQuestion.includes('"cognitiveLevel"')) {
        json = beforeLastQuestion.trimEnd()
        if (json.endsWith(',')) {
          json = json.slice(0, -1)
        }
      }
    }
    
    // Close any open brackets/braces
    while (bracketCount > 0) {
      json += ']'
      bracketCount--
    }
    while (braceCount > 0) {
      json += '}'
      braceCount--
    }
  }
  
  return json
}

export async function POST(request: NextRequest) {
  let stage = "authentication"
  try {
    const backend = await studentBackend(request)
    const { fileId, userId, length = 10, difficulty = "moderate", content } = await request.json()
    if (userId !== undefined && userId !== backend.uid) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 })
    }
    if (content !== undefined) {
      return NextResponse.json({ error: "Direct evaluator uploads require authorized evaluator access" }, { status: 403 })
    }
    if (!isDocumentId(fileId) || ![5, 10, 20].includes(length) ||
        !["easy", "moderate", "hard"].includes(difficulty)) {
      return NextResponse.json({ error: "Invalid quiz options" }, { status: 400 })
    }
    stage = "classifier admission"
    await reserveQuizGeneration(backend)
    stage = "storage"
    const file = await backend.readOwnedFile(fileId)
    const fileName = file.fileName
    stage = "extraction"
    let extractedContent: string
    try {
      extractedContent = await extractFileContent(file.fileData, file.fileType, fileName)
    } catch (error) {
      const reason = error instanceof Error ? error.message : ""
      const safe = ["PDF reader runtime unavailable", "PDF is password protected", "PDF is invalid or damaged", "PDF text extraction failed"].includes(reason)
        ? reason : "Could not read text from this file"
      throw new BackendError(422, safe)
    }

    if (!extractedContent || extractedContent.length === 0) {
      return NextResponse.json({ error: "No content extracted from file" }, { status: 400 })
    }

    stage = "AI generation"
    console.log("[STUDI] Extracted study text characters:", extractedContent.length)
    
    // Anderson & Krathwohl Taxonomy Distribution based on difficulty
    const taxonomyDistribution = getTaxonomyDistribution(difficulty, length)
    const taxonomyInstructions = buildTaxonomyInstructions(taxonomyDistribution)
    
    const systemPrompt = `You are an expert educational quiz creator using Anderson & Krathwohl's Revised Bloom's Taxonomy. Create a quiz with ${length} multiple choice questions based on the provided study material.

SUPPORTED COGNITIVE LEVELS (STUDI research scope):
1. REMEMBER - Recall facts and basic concepts (Define, List, Name, State, Identify)
2. UNDERSTAND - Explain ideas or concepts (Explain, Summarize, Describe, Interpret)
3. APPLY - Use information in new situations (Apply, Demonstrate, Solve, Use)
4. ANALYZE - Draw connections among ideas (Compare, Contrast, Differentiate, Examine)

QUESTION DISTRIBUTION FOR THIS QUIZ:
${taxonomyInstructions}

Return ONLY valid JSON in this format:
{
  "fileName": "filename",
  "questions": [
    {
      "id": 1,
      "question": "Question text here?",
      "options": ["Option 1", "Option 2", "Option 3", "Option 4"],
      "correctAnswers": [0],
      "type": "single",
      "cognitiveLevel": "Remember",
      "explanation": "Brief reason the correct answer is supported by the study material."
    }
  ]
}

Rules:
- Generate EXACTLY ${length} questions following the distribution above
- Each question MUST have a "cognitiveLevel" field with one of: "Remember", "Understand", "Apply", "Analyze"
- Label the intended cognitive demand of the question, not just its action verb. Do not generate questions at unsupported levels. Follow the requested counts, including zero counts.
- Each question should have 4 distinct, plausible options; ensure only the keyed answer(s) satisfy the question.
- Every question MUST include a nonempty "explanation": one concise sentence (aim for 10–20 words) explaining why the correct answer(s) are correct, grounded in the study material. Do not merely restate the answer. For multiple answers, explain the shared reason or briefly cover each correct answer.
- Explanations and options must not refer to option letters, numbers, or positions; options will be shuffled. Avoid choices such as "all of the above" or "both A and B".
- correctAnswers array contains the index(es) of correct options (0-3)
- type should be "single" for one correct answer, "multiple" for multiple correct answers
- Return ONLY valid JSON, no other text`

    const groqModel = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b"
    // Keep the existing smaller-quiz budget; give 20 explanations bounded headroom.
    const completionLimit = length === 20 ? 6144 : 4096
    const groqResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: groqModel,
        messages: [
          {
            role: "system",
            content: systemPrompt,
          },
          {
            role: "user",
            content: `Study Material from "${fileName}":\n\n${extractedContent}`,
          },
        ],
        temperature: 0.7,
        max_completion_tokens: completionLimit,
      }),
    })

    if (!groqResponse.ok) {
      console.error("[STUDI] Groq HTTP status:", groqResponse.status)
      throw new BackendError(502, groqResponse.status === 429 ? "Quiz AI service is rate limited; try again later" : "Quiz AI service returned HTTP " + groqResponse.status)
    }

    stage = "AI response"
    const groqData = await groqResponse.json()
    const choice = groqData.choices?.[0]
    const text = choice?.message?.content
    const finishReason = ["stop", "length", "content_filter", "tool_calls", "function_call"].includes(choice?.finish_reason) ? choice.finish_reason : "unknown"
    const safeTokens = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null
    // Log only counts and whitelisted status, never source text, answers, credentials or user identity.
    console.info("[STUDI] Groq completion", JSON.stringify({
      requestedQuestions: length, completionLimit, finishReason,
      promptTokens: safeTokens(groqData.usage?.prompt_tokens),
      completionTokens: safeTokens(groqData.usage?.completion_tokens),
      totalTokens: safeTokens(groqData.usage?.total_tokens),
      reasoningTokens: safeTokens(groqData.usage?.completion_tokens_details?.reasoning_tokens),
      responseCharacters: typeof text === "string" ? text.length : 0
    }))
    if (finishReason === "length")
      throw new BackendError(502, "Quiz AI reached its response token limit; try a shorter quiz")
    if (typeof text !== "string" || !text.trim()) throw new BackendError(502, "Quiz AI returned no answer")

    // Parse the AI response - try multiple approaches with repair
    let quizData
    try {
      // First try: direct JSON parse
      quizData = JSON.parse(text)
    } catch {
      // Second try: repair and parse
      try {
        const repairedJSON = repairJSON(text)
        quizData = JSON.parse(repairedJSON)
      } catch (repairError) {
        console.error("[STUDI] JSON repair failed")
        throw new BackendError(502, "Quiz AI returned incomplete or invalid questions; try 5 questions first")
      }
    }

    // Reject incomplete feedback before inference and saving; no extra AI request or automatic retry.
    if (!hasQuizExplanations(quizData?.questions, length))
      throw new BackendError(502, "Quiz AI returned incomplete answer explanations; try again")

    // Final labels come only from the independently trained classifier.
    stage = "cognitive classification"
    const classified = await classifyGeneratedQuiz(quizData?.questions, length)
    const classification = {...classified.classification,groqModel,requestedDistribution:taxonomyDistribution}
    stage = "saving quiz"
    await backend.saveGeneratedQuiz({ fileId, fileName, difficulty, questions: classified.questions, classification })
    return NextResponse.json({fileName,questions:classified.questions,classification})
  } catch (error: any) {
    if (error instanceof BackendError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error("[STUDI] Quiz generation failed", error instanceof Error ? error.name : "unknown")
    return NextResponse.json({ error: "Quiz failed during " + stage }, { status: 500 })
  }
}
