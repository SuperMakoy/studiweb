import { generateText } from "ai"
import { groq } from "@ai-sdk/groq"
import { BackendError, isDocumentId, studentBackend } from "@/lib/server-firestore"
import { extractFileContent } from "@/lib/file-extraction-service"

export const runtime = "nodejs"

export async function POST(request: Request) {
  try {
    const backend = await studentBackend(request)
    const { fileId, userId, message, chatHistory = [] } = await request.json()
    if (userId !== undefined && userId !== backend.uid) {
      return Response.json({ error: "Access denied" }, { status: 403 })
    }
    if (!isDocumentId(fileId) || typeof message !== "string" || !message.trim() || message.length > 4000 ||
        !Array.isArray(chatHistory) || chatHistory.length > 10 ||
        !chatHistory.every((msg: any) => msg && ["user", "assistant"].includes(msg.role) &&
          typeof msg.content === "string" && msg.content.length <= 8000)) {
      return Response.json({ error: "Invalid chat input" }, { status: 400 })
    }
    const file = await backend.readOwnedFile(fileId)
    const fileName = file.fileName
    const fileContent = (await extractFileContent(file.fileData, file.fileType, fileName)).slice(0, 8000)
    if (!fileContent.trim()) return Response.json({ error: "No content extracted from file" }, { status: 422 })
    const conversationContext = chatHistory
      .map((msg: any) => `${msg.role === "user" ? "Student" : "AI Tutor"}: ${msg.content}`)
      .join("\n")

    const systemPrompt = `You are an expert AI tutor helping a student study their materials. You have access to the student's study document titled "${fileName}".

Your role is to:
- Answer questions clearly and concisely
- Explain concepts in an easy-to-understand way
- Provide examples when helpful
- Create practice questions or quizzes when asked
- Encourage active learning
- Be patient and supportive

Study Material Context:
${fileContent}

Previous Conversation:
${conversationContext}

Respond naturally and helpfully to the student's question.`

    const { text } = await generateText({
      model: groq(process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b"),
      maxOutputTokens: 2048,
      system: systemPrompt,
      prompt: `Student's Question: ${message}`,
    })

    return Response.json({ response: text })
  } catch (error: any) {
    if (error instanceof BackendError) return Response.json({ error: error.message }, { status: error.status })
    console.error("[STUDI] Study chat failed", error instanceof Error ? error.name : "unknown")
    return Response.json({ error: "Failed to process message" }, { status: 500 })
  }
}
