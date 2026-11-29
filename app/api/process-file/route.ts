import { type NextRequest, NextResponse } from "next/server"
import { BackendError, studentBackend } from "@/lib/server-firestore"

export const runtime = "nodejs"

// Legacy upload endpoint. Large files and document parsing belong to the
// upcoming private-storage workflow; never return placeholder extracted text.
export async function POST(request: NextRequest) {
  try {
    await studentBackend(request)
    const declared = Number(request.headers.get("content-length") || 0)
    if (declared > 1100000) return NextResponse.json({ error: "Upload too large" }, { status: 413 })
    if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      return NextResponse.json({ error: "Provide a multipart file upload" }, { status: 400 })
    }
    const formData = await request.formData()
    const file = formData.get("file")
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 })
    }
    if (file.size > 1000000) return NextResponse.json({ error: "Upload too large" }, { status: 413 })
    if (file.type !== "text/plain") {
      return NextResponse.json({ error: "Legacy processing supports TXT only; document extraction requires the file-library workflow" }, { status: 415 })
    }
    const content = (await file.text()).trim().slice(0, 5000)
    if (!content) return NextResponse.json({ error: "No text extracted" }, { status: 422 })
    return NextResponse.json({ success: true, fileName: file.name, fileSize: file.size, content },
      { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    if (error instanceof BackendError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error("[STUDI] Legacy file processing failed", error instanceof Error ? error.name : "unknown")
    return NextResponse.json({ error: "Failed to process file" }, { status: 500 })
  }
}
