"use client"

import type React from "react"
import { useRef, useState, useEffect, forwardRef } from "react"
import { createPortal } from "react-dom"
import { uploadStudyFile, R2_FILES_ENABLED, MAX_UPLOAD_BYTES } from "@/lib/file-service"
import { useAuth } from "@/hooks/use-auth"

interface FileUploadButtonProps {
  onFileAdd: (file: any) => void
  onError?: (error: string) => void
}

const FileUploadButton = forwardRef<HTMLButtonElement, FileUploadButtonProps>(
  ({ onFileAdd, onError }, ref) => {
    const fileInputRef = useRef<HTMLInputElement>(null)
    const [isLoading, setIsLoading] = useState(false)
    const [uploadName, setUploadName] = useState("")
    const [uploadSize, setUploadSize] = useState(0)
    const [elapsedSeconds, setElapsedSeconds] = useState(0)
    const [isSavingName, setIsSavingName] = useState(false)
    const [uploadError, setUploadError] = useState("")
    const [showModal, setShowModal] = useState(false)
    const [customName, setCustomName] = useState("")
    const [uploadedFile, setUploadedFile] = useState<any>(null)
    const [showBlockedPopup, setShowBlockedPopup] = useState(false)
    const { user } = useAuth()

    const reportError = (message: string) => {
      if (onError) onError(message)
      else setUploadError(message)
    }

    useEffect(() => {
      if (!isLoading) return
      const start = Date.now()
      const timer = window.setInterval(() => setElapsedSeconds(Math.floor((Date.now() - start) / 1000)), 250)
      return () => window.clearInterval(timer)
    }, [isLoading])

    const handleClick = () => {
      if (!isLoading && !showModal && !showBlockedPopup && !uploadError) fileInputRef.current?.click()
    }

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files
      if (!files || files.length === 0 || isLoading || showModal) return

      if (!user) {
        reportError("Please sign in to upload files")
        e.target.value = ""
        return
      }

      const file = files[0]

      const fileName = file.name.toLowerCase()
      const isPDF = fileName.endsWith(".pdf") || file.type === "application/pdf"
      const isPPT =
        fileName.endsWith(".ppt") ||
        fileName.endsWith(".pptx") ||
        file.type === "application/vnd.ms-powerpoint" ||
        file.type === "application/vnd.openxmlformats-officedocument.presentationml.presentation"

      if ((!R2_FILES_ENABLED && isPDF) || isPPT) {
        setShowBlockedPopup(true)
        if (fileInputRef.current) {
          fileInputRef.current.value = ""
        }
        return
      }

      const maxSize = MAX_UPLOAD_BYTES
      if (file.size > maxSize) {
        reportError(R2_FILES_ENABLED ? "File size must be at most 3 MB" : "File size must be at most 750 KB")
        e.target.value = ""
        return
      }

      const validTypes = [
        "text/plain",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ]
      if (R2_FILES_ENABLED ? !/\.(txt|docx|pdf)$/i.test(file.name) : !validTypes.includes(file.type)) {
        reportError(R2_FILES_ENABLED ? "Only TXT, DOCX and PDF files are supported" : "Only TXT and DOC files are supported")
        e.target.value = ""
        return
      }

      try {
        setUploadName(file.name)
        setUploadSize(file.size)
        setElapsedSeconds(0)
        setIsLoading(true)
        const uploaded = await uploadStudyFile(file)
        setUploadedFile(uploaded)
        setCustomName(uploaded.fileName)
        setShowModal(true)
      } catch (error: any) {
        console.error("Error uploading file:", error)
        reportError(error.message || "Failed to upload file")
        if (fileInputRef.current) {
          fileInputRef.current.value = ""
        }
      } finally {
        setIsLoading(false)
      }
    }

    const handleConfirmName = async () => {
      if (isSavingName || !uploadedFile) return
      if (!customName.trim()) {
        reportError("File name cannot be empty")
        return
      }

      try {
        setIsSavingName(true)
        const { updateFileDisplayName } = await import("@/lib/file-service")
        await updateFileDisplayName(uploadedFile.id, customName)

        const fileWithCustomName = { ...uploadedFile, displayName: customName }
        onFileAdd(fileWithCustomName)
        setShowModal(false)
        setCustomName("")
        setUploadedFile(null)
      } catch (error: any) {
        console.error("Error updating file name:", error)
        reportError(error.message || "Failed to update file name")
      } finally {
        setIsSavingName(false)
        if (fileInputRef.current) {
          fileInputRef.current.value = ""
        }
      }
    }

    const handleCancel = () => {
      if (isSavingName) return
      // The upload already succeeded; keep its original name if renaming is skipped.
      if (uploadedFile) onFileAdd(uploadedFile)
      setShowModal(false)
      setCustomName("")
      setUploadedFile(null)
      setIsLoading(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ""
      }
    }

    return (
      <>
        <input
          ref={fileInputRef}
          type="file"
          accept={R2_FILES_ENABLED ? ".txt,.docx,.pdf" : ".txt,.doc,.docx"}
          onChange={handleFileChange}
          className="hidden"
          disabled={isLoading || showModal}
        />
        <button
          ref={ref}
          onClick={handleClick}
          disabled={isLoading || showModal}
          className="pointer-events-auto z-10 bg-[#5B6EE8] text-white px-6 py-2 font-bold rounded-lg hover:bg-[#4A5AC9] transition disabled:opacity-50 cursor-pointer"
        >
          {isLoading ? "Uploading..." : "+ Add new"}
        </button>

        {typeof document !== "undefined" && (isLoading || showModal || showBlockedPopup || uploadError) && createPortal(
          <>
        {isLoading && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#08091b]/80 p-4 backdrop-blur-sm">
            <div role="status" aria-busy="true" className="w-full max-w-md rounded-2xl border border-white/10 bg-[#14152b] p-6 text-white shadow-2xl">
              <div className="mb-5 flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#5B6EE8]/20">
                  <span aria-hidden="true" className="h-6 w-6 animate-spin motion-reduce:animate-none rounded-full border-2 border-[#9baeff]/30 border-t-[#9baeff]" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-bold">Uploading file</h2>
                  <p className="mt-1 text-sm text-white/60">Please keep this page open.</p>
                </div>
              </div>
              <p className="truncate text-sm font-semibold" title={uploadName}>{uploadName}</p>
              <div className="mt-2 flex justify-between text-xs text-white/60">
                <span>{uploadSize >= 1000000 ? (uploadSize / 1000000).toFixed(2) + " MB" : (uploadSize / 1000).toFixed(1) + " KB"}</span>
                <span aria-hidden="true" className="tabular-nums">{Math.floor(elapsedSeconds / 60)}:{String(elapsedSeconds % 60).padStart(2, "0")} elapsed</span>
              </div>
              <div role="progressbar" aria-label="Upload in progress" className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
                <div className="studi-upload-indicator h-full w-1/2 rounded-full bg-gradient-to-r from-[#5B6EE8] to-[#9baeff]" style={{animation: "studi-upload-progress 1.4s ease-in-out infinite"}} />
              </div>
              <style>{`@keyframes studi-upload-progress { 0% { transform: translateX(-100%); } 100% { transform: translateX(200%); } } @media (prefers-reduced-motion: reduce) { .studi-upload-indicator { animation: none !important; width: 100%; opacity: .6; } }`}</style>
              <p className="mt-3 text-xs text-white/50">Uploading and saving. Completion will be confirmed by the server.</p>
            </div>
          </div>
        )}

        {showBlockedPopup && (
          <div className="fixed inset-0 bg-black/60 z-[9999] flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl p-8 max-w-md w-full mx-4 shadow-2xl animate-in fade-in zoom-in duration-200">
              <div className="text-center">
                <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg className="w-8 h-8 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </div>
                <h2 className="text-2xl font-bold text-gray-900 mb-3">File Type Not Supported</h2>
                <p className="text-gray-600 mb-6 leading-relaxed">
                  {R2_FILES_ENABLED ? "PowerPoint files are not supported. Please upload TXT, DOCX or PDF files instead." : "PDF and PowerPoint files are not supported at this time. Please upload TXT or Word files instead."}
                </p>
                <button
                  onClick={() => setShowBlockedPopup(false)}
                  className="w-full px-6 py-3 bg-[#5B6EE8] text-white rounded-lg hover:bg-[#4A5AC9] font-semibold text-lg transition-colors"
                >
                  Got it
                </button>
              </div>
            </div>
          </div>
        )}

        {showModal && (
          <div className="fixed inset-0 bg-black/60 z-[9999] flex items-center justify-center">
            <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4 shadow-lg">
              <h2 className="text-xl font-bold text-gray-900 mb-4">Rename Your File</h2>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                disabled={isSavingName}
                placeholder="Enter a name for your file"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg mb-4 focus:outline-none focus:ring-2 focus:ring-[#5B6EE8]"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleConfirmName()
                  if (e.key === "Escape") handleCancel()
                }}
              />
              <div className="flex gap-3 justify-end">
                <button
                  onClick={handleCancel}
                  disabled={isSavingName}
                  className="px-4 py-2 text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  Keep original name
                </button>
                <button
                  onClick={handleConfirmName}
                  disabled={isSavingName}
                  className="px-4 py-2 bg-[#5B6EE8] text-white rounded-lg hover:bg-[#4A5AC9]"
                >
                  {isSavingName ? "Saving..." : "Save"}
                </button>
              </div>
            </div>
          </div>
        )}
        {uploadError && (
          <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4">
            <div role="alertdialog" aria-label="Upload error" className="w-full max-w-md rounded-2xl border border-white/10 bg-[#14152b] p-6 text-white shadow-2xl">
              <h2 className="text-lg font-bold">Unable to complete request</h2>
              <p className="mt-3 break-words text-sm text-white/70">{uploadError}</p>
              <button onClick={() => setUploadError("")} className="mt-5 w-full rounded-lg bg-[#5B6EE8] px-4 py-2 font-semibold">Got it</button>
            </div>
          </div>
        )}
          </>,
          document.body
        )}
      </>
    )
  }
)

FileUploadButton.displayName = "FileUploadButton"

export default FileUploadButton