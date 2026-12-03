import { generateText } from "ai"
import { groq } from "@ai-sdk/groq"
import { BackendError, studentBackend } from "@/lib/server-firestore"
import { hasSupportedCognitiveLevels } from "@/lib/quiz-taxonomy.mjs"

export const runtime = "nodejs"

export async function POST(request: Request) {
  try {
    await studentBackend(request)
    const { fileContent } = await request.json()

    if (typeof fileContent !== "string" || !fileContent.trim() || fileContent.length > 20000) {
      return Response.json({ error: "Provide 1–20000 characters of study content" }, { status: 400 })
    }

    const systemPrompt = `You are an expert educational quiz creator. Your ONLY job is to return valid JSON.

RETURN EXACTLY THIS JSON STRUCTURE - no other text:
{
  "fileName": "Study Material",
  "questions": [
    {
      "id": 1,
      "question": "What is...?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctAnswers": [0],
      "type": "single",
      "cognitiveLevel": "Remember",
      "explanation": "This is the correct answer because [reason in 2-3 sentences]."
    }
  ]
}

ABSOLUTE RULES - FOLLOW EXACTLY:
1. Create 5-10 questions from the study material
2. Every question needs EXACTLY 4 options: options[0], options[1], options[2], options[3]
3. correctAnswers: array with index numbers (e.g., [0] means first option is correct)
4. type: use "single" OR "multiple"
5. cognitiveLevel: MUST be "Remember", "Understand", "Apply", or "Analyze"
6. explanation: 2-4 sentences explaining WHY this answer is correct
7. Mix the four supported cognitive levels across questions; label intended cognitive demand, not just action verbs
8. VALID JSON ONLY - no markdown, no code blocks, no extra text
9. No trailing commas
10. All strings in double quotes

Return only the JSON object.`

    const { text } = await generateText({
      model: groq(process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b"),
      maxOutputTokens: 4096,
      system: systemPrompt,
      prompt: `Study Material:\n${fileContent}`,
    })

    // Parse the AI response
    let quizData
    try {
      // Clean the response first - remove markdown code blocks if present
      let cleanedText = text.trim()
      if (cleanedText.startsWith("```json")) {
        cleanedText = cleanedText.replace(/^```json\s*/, "").replace(/```\s*$/, "")
      } else if (cleanedText.startsWith("```")) {
        cleanedText = cleanedText.replace(/^```\s*/, "").replace(/```\s*$/, "")
      }
      
      // Try to extract JSON from the response
      const jsonMatch = cleanedText.match(/\{[\s\S]*\}/)
      if (!jsonMatch) {
        console.error("[STUDI] Quiz response was not JSON")
        throw new Error("No JSON found in response")
      }
      
      try {
        quizData = JSON.parse(jsonMatch[0])
      } catch (e) {
        // If parsing fails, try removing any trailing/leading whitespace or commas
        const cleanedJson = jsonMatch[0].replace(/,\s*}/, "}").replace(/,\s*]/, "]")
        quizData = JSON.parse(cleanedJson)
      }
    } catch (parseError: any) {
      console.error("[STUDI] Legacy quiz response parsing failed")
      throw new Error("Failed to parse AI response as valid JSON")
    }

    if (!hasSupportedCognitiveLevels(quizData?.questions, 5, 10)) {
      throw new BackendError(502, "Quiz AI returned an incomplete quiz or unsupported cognitive levels; try again")
    }

    // Ensure all questions have required fields including explanation
    if (quizData.questions && Array.isArray(quizData.questions)) {
      quizData.questions = quizData.questions.map((q: any, idx: number) => ({
        id: q.id ?? idx + 1,
        question: q.question ?? "",
        options: q.options ?? [],
        correctAnswers: q.correctAnswers ?? [0],
        type: q.type ?? "single",
        cognitiveLevel: q.cognitiveLevel,
        explanation: q.explanation ?? "Refer to the study material for the explanation of this answer.",
      }))
    }

    return Response.json(quizData)
  } catch (error: any) {
    if (error instanceof BackendError) return Response.json({ error: error.message }, { status: error.status })
    console.error("[STUDI] Legacy quiz generation failed", error instanceof Error ? error.name : "unknown")
    return Response.json({ error: "Failed to generate quiz" }, { status: 500 })
  }
}
