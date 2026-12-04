"use client"

import Link from "next/link"
import StudentBreadcrumb from "@/components/dashboard/student-breadcrumb"
import TouchFileDrag from "@/components/file-library/touch-file-drag"
import { Search, X } from "lucide-react"
import { groupLibraryFiles, libraryFileType, librarySize, sortLibraryItems, searchLibrary } from "@/lib/library-view.mjs"
import { useState, useEffect, useRef, Fragment, type DragEvent } from "react"
import { 
  getUserFiles, 
  deleteMultipleFiles, 
  getUserFolders, 
  createFolder, 
  deleteFolder,
  moveFileToFolder,
  type StudyFile,
  type Folder 
} from "@/lib/file-service"
import { useAuth } from "@/hooks/use-auth"
import Sidebar from "@/components/dashboard/sidebar"
import MobileHeaderNav from "@/components/dashboard/mobile-header-nav"
import FileUploadButton from "@/components/file-library/file-upload-button"

// ─── macOS-style Folder Icon ──────────────────────────────────────────────────
function FolderIcon({ size = 56, color = "#F5A623" }: { size?: number; color?: string }) {
  const w = size
  const h = size * 0.82
  return (
    <svg width={w} height={h} viewBox="0 0 56 46" fill="none" xmlns="http://www.w3.org/2000/svg">
      {/* Drop shadow */}
      <ellipse cx="28" cy="44" rx="18" ry="3" fill="rgba(0,0,0,0.25)" />
      {/* Folder back body */}
      <rect x="2" y="10" width="52" height="33" rx="4" fill={color} opacity="0.35" />
      {/* Folder tab */}
      <path d="M4 10 L4 7 Q4 5 6 5 L20 5 Q23 5 24 8 L26 10 Z" fill={color} />
      {/* Folder body */}
      <rect x="2" y="10" width="52" height="32" rx="4" fill={color} />
      {/* Inner highlight — gives 3D depth */}
      <rect x="2" y="10" width="52" height="8" rx="4" fill="rgba(255,255,255,0.18)" />
      {/* Bottom shadow line */}
      <rect x="2" y="38" width="52" height="4" rx="4" fill="rgba(0,0,0,0.15)" />
      {/* Subtle inner lines */}
      <line x1="10" y1="22" x2="46" y2="22" stroke="rgba(255,255,255,0.15)" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="10" y1="27" x2="38" y2="27" stroke="rgba(255,255,255,0.1)" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

// ─── Add Button with Dropdown ─────────────────────────────────────────────────
function AddButton({ onAddFile, onAddFolder }: { onAddFile: () => void; onAddFolder: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [])

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        suppressHydrationWarning
        onClick={() => setOpen((v) => !v)}
        style={{
          width: 38, height: 38,
          borderRadius: 10,
          background: open
            ? "rgba(91,110,232,0.35)"
            : "linear-gradient(135deg,#5B6EE8,#7b5ea7)",
          border: "none",
          color: "#fff",
          display: "flex", alignItems: "center", justifyContent: "center",
          cursor: "pointer",
          boxShadow: open ? "none" : "0 4px 14px rgba(91,110,232,0.4)",
          transition: "all .2s",
          flexShrink: 0,
        }}
        title="Add"
      >
        {/* Plus icon — rotates to X when open */}
        <svg
          width="16" height="16" viewBox="0 0 16 16" fill="none"
          style={{ transform: open ? "rotate(45deg)" : "rotate(0deg)", transition: "transform .2s ease" }}
        >
          <path d="M8 3v10M3 8h10" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>

      {/* Dropdown */}
      {open && (
        <div style={{
          position: "absolute", top: "calc(100% + 8px)", right: 0,
          background: "#0d0d2b",
          border: "1px solid rgba(255,255,255,0.1)",
          borderRadius: 12,
          padding: "6px",
          minWidth: 160,
          boxShadow: "0 16px 40px rgba(0,0,0,0.5)",
          zIndex: 50,
          animation: "ddPop .15s cubic-bezier(0.34,1.56,0.64,1)",
        }}>
          {/* Add File */}
          <button
            suppressHydrationWarning
            onClick={() => { onAddFile(); setOpen(false) }}
            style={{
              width: "100%", padding: "10px 14px",
              borderRadius: 8, border: "none",
              background: "transparent",
              color: "rgba(255,255,255,0.75)",
              fontSize: 13, fontWeight: 600,
              fontFamily: "inherit",
              display: "flex", alignItems: "center", gap: 10,
              cursor: "pointer", transition: "background .15s", textAlign: "left",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(91,110,232,0.15)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <div style={{
              width: 28, height: 28, borderRadius: 7,
              background: "rgba(91,110,232,0.2)",
              display: "flex", alignItems: "center", justifyContent: "center",
              flexShrink: 0,
            }}>
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                <rect x="2" y="1" width="10" height="12" rx="2" stroke="#9baeff" strokeWidth="1.3" />
                <path d="M4.5 5h5M4.5 7.5h5M4.5 10h3" stroke="#9baeff" strokeWidth="1.1" strokeLinecap="round" />
              </svg>
            </div>
            Add File
          </button>

          {/* Divider */}
          <div style={{ height: 1, background: "rgba(255,255,255,0.06)", margin: "4px 6px" }} />

          {/* New Folder */}
          <button
            suppressHydrationWarning
            onClick={() => { onAddFolder(); setOpen(false) }}
            style={{
              width: "100%", padding: "10px 14px",
              borderRadius: 8, border: "none",
              background: "transparent",
              color: "rgba(255,255,255,0.75)",
              fontSize: 13, fontWeight: 600,
              fontFamily: "inherit",
              display: "flex", alignItems: "center", gap: 10,
              cursor: "pointer", transition: "background .15s", textAlign: "left",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(245,166,35,0.12)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <div style={{
              width: 28, height: 28, borderRadius: 7,
              background: "rgba(245,166,35,0.15)",
              display: "flex", alignItems: "center", justifyContent: "center",
              flexShrink: 0,
            }}>
              <FolderIcon size={16} />
            </div>
            New Folder
          </button>
        </div>
      )}
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function FileLibraryPage() {
  const { user, loading } = useAuth()
  const [files, setFiles] = useState<StudyFile[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [searchCollapsed, setSearchCollapsed] = useState<Set<string>>(new Set())
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set())
  const [isDeleting, setIsDeleting] = useState(false)
  const [isMoving, setIsMoving] = useState(false)
  const [folders, setFolders] = useState<Folder[]>([])
  const [showCreateFolder, setShowCreateFolder] = useState(false)
  const [newFolderName, setNewFolderName] = useState("")
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set())
  const [showUploadTrigger, setShowUploadTrigger] = useState(false)
  const fileInputTriggerRef = useRef<HTMLButtonElement>(null)
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<"grid" | "details">("grid")
  useEffect(() => { try { if (localStorage.getItem("studi:library-view") === "details") setViewMode("details") } catch {} }, [])
  const changeView = (mode: "grid" | "details") => { setViewMode(mode); try { localStorage.setItem("studi:library-view", mode) } catch {} }

  useEffect(() => {
    if (loading) return
    if (!user) { setIsLoading(false); return }
    const loadData = async () => {
      try {
        const [userFiles, userFolders] = await Promise.all([
          getUserFiles(),
          getUserFolders(),
        ])
        setFiles(userFiles)

        setFolders(userFolders)
      } catch (error) {
        console.error("Error loading files and folders:", error)
        setFiles([])

        setFolders([])
      } finally {
        setIsLoading(false)
      }
    }
    loadData()
  }, [user, loading])

  // Trigger hidden FileUploadButton when Add File is selected
  useEffect(() => {
    if (showUploadTrigger) {
      fileInputTriggerRef.current?.click()
      setShowUploadTrigger(false)
    }
  }, [showUploadTrigger])

  const searching = searchQuery.trim().length > 0
  const {files: filteredFiles, folders: visibleFolders} = searchLibrary(files, folders, searchQuery)
  const visibleExpanded = searching ? new Set(visibleFolders.filter(folder=>!searchCollapsed.has(folder.id)).map(folder=>folder.id)) : expandedFolders

  const handleSearchChange = (value:string) => {
    setSearchQuery(value)
    setSearchCollapsed(new Set())
    setSelectedFiles(new Set())
  }

  const handleSelectAll = (checked: boolean) => {
    setSelectedFiles(checked ? new Set(filteredFiles.map((f) => f.id)) : new Set())
  }

  const handleToggleFile = (fileId: string) => {
    const newSelected = new Set(selectedFiles)
    newSelected.has(fileId) ? newSelected.delete(fileId) : newSelected.add(fileId)
    setSelectedFiles(newSelected)
  }

  const handleDeleteSelected = async () => {
    if (selectedFiles.size === 0) return
    if (!confirm(`Delete ${selectedFiles.size} file(s)? This cannot be undone.`)) return
    setIsDeleting(true)
    try {
      await deleteMultipleFiles(Array.from(selectedFiles))
      const updatedFiles = files.filter((f) => !selectedFiles.has(f.id))
      setFiles(updatedFiles)

      setSelectedFiles(new Set())
    } catch (error) {
      console.error("Error deleting files:", error)
      alert("Failed to delete files")
    } finally {
      setIsDeleting(false)
    }
  }

  const handleFileAdd = (newFile: any) => {
    const updatedFiles = [...files, newFile].sort((a, b) =>
      (a.displayName || a.fileName).localeCompare(b.displayName || b.fileName)
    )
    setFiles(updatedFiles)

  }

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return
    try {
      const newFolder = await createFolder(newFolderName.trim())
      setFolders([...folders, newFolder].sort((a, b) => a.name.localeCompare(b.name)))
      setNewFolderName("")
      setShowCreateFolder(false)
    } catch (error) {
      console.error("Error creating folder:", error)
      alert("Failed to create folder")
    }
  }
  
  const handleDeleteFolder = async (folderId: string) => {
    if (!confirm("Delete this folder? Files inside will be moved to the root.")) return
    try {
      await deleteFolder(folderId)
      setFolders(folders.filter(f => f.id !== folderId))
      // Refresh files to update their folderId
      const userFiles = await getUserFiles()
      setFiles(userFiles)

      setExpandedFolders(prev => {
        const next = new Set(prev)
        next.delete(folderId)
        return next
      })
    } catch (error) {
      console.error("Error deleting folder:", error)
      alert("Failed to delete folder")
    }
  }

  const handleDropOnFolder = async (folderId: string | null, fileId: string) => {
    if (isMoving || isDeleting || (folderId !== null && !folders.some(folder=>folder.id===folderId)) || !files.some(f => f.id === fileId && (f.folderId || null) !== folderId)) return
    setIsMoving(true)
    try {
      await moveFileToFolder(fileId, folderId)
      // Update local state
      setFiles(prevFiles => prevFiles.map(f => 
        f.id === fileId ? { ...f, folderId, lastModified: new Date() } : f
      ))
    } catch (error) {
      console.error("Error moving file:", error)
      alert("Failed to move file")
    } finally {
      setIsMoving(false)
    }
  }

  const {root: rootFiles, groups: folderGroups} = groupLibraryFiles(filteredFiles, visibleFolders)
  const getFilesInFolderLocal = (folderId: string) => folderGroups.get(folderId) || []
  const getRootFiles = () => rootFiles

  const toggleFolderExpand = (folderId: string) => {
    if (searching) {
      setSearchCollapsed(previous=>{const next=new Set(previous);if(next.has(folderId))next.delete(folderId);else next.add(folderId);return next})
      return
    }
    const newExpanded = new Set(expandedFolders)
    newExpanded.has(folderId) ? newExpanded.delete(folderId) : newExpanded.add(folderId)
    setExpandedFolders(newExpanded)
  }

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return "0 B"
    const k = 1024
    const sizes = ["B", "KB", "MB"]
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + " " + sizes[i]
  }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Syne:wght@700;800&display=swap');
        .fl-page * { box-sizing: border-box; }
        .fl-page { font-family: 'DM Sans', 'Segoe UI', sans-serif; }

        @keyframes ddPop {
          from { opacity: 0; transform: scale(0.92) translateY(-4px); }
          to   { opacity: 1; transform: scale(1) translateY(0); }
        }

        @keyframes flBlob {
          0%,100% { transform: scale(1); }
          50% { transform: scale(1.08); }
        }
        .fl-blob { animation: flBlob ease-in-out infinite; }

        /* folder card */
        .fl-folder-card {
          padding: 16px 14px;
          border-radius: 14px;
          background: rgba(255,255,255,0.04);
          border: 1px solid rgba(255,255,255,0.08);
          cursor: pointer;
          transition: all .2s;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
          text-align: center;
          position: relative;
          overflow: hidden;
        }
        .fl-folder-card:hover {
          border-color: rgba(245,166,35,0.4);
          background: rgba(245,166,35,0.06);
          transform: translateY(-2px);
          box-shadow: 0 8px 24px rgba(0,0,0,0.3);
        }
        .fl-folder-card::before {
          content: '';
          position: absolute; top: 0; left: 0; right: 0; height: 2px;
          background: linear-gradient(90deg, rgba(245,166,35,0.5), transparent);
        }

        /* file card */
        .fl-file-card {
          background: rgba(255,255,255,0.04);
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 16px;
          padding: 16px;
          cursor: pointer;
          transition: all .2s;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
        }
        .fl-file-card:hover {
          border-color: rgba(91,110,232,0.35);
          transform: translateY(-2px);
          box-shadow: 0 8px 24px rgba(0,0,0,0.3);
        }
        .fl-file-card.selected {
          border-color: rgba(91,110,232,0.5);
          background: rgba(91,110,232,0.1);
        }
        
        /* Drag styles */
        [draggable="true"] {
          cursor: grab;
        }
        [draggable="true"]:active {
          cursor: grabbing;
        }
        .fl-folder-card.drag-over {
          border-color: rgba(91,110,232,0.6) !important;
          background: rgba(91,110,232,0.15) !important;
        }

        .fl-details-scroll { width:100%; max-width:100%; min-width:0; overflow-x:auto; touch-action:pan-x pan-y; -webkit-overflow-scrolling:touch; border:1px solid rgba(255,255,255,0.08); border-radius:14px; background:rgba(255,255,255,0.025); }
        .fl-details-table { width:100%; min-width:650px; border-collapse:collapse; font-size:12px; }
        .fl-details-table th { text-align:left; color:rgba(255,255,255,0.48); font-size:11px; font-weight:600; background:rgba(255,255,255,0.035); }
        .fl-details-table th,.fl-details-table td { padding:10px 12px; border-bottom:1px solid rgba(255,255,255,0.06); }
        .fl-details-table tbody tr:hover { background:rgba(255,255,255,0.04); }
        .fl-details-table tr:last-child td { border-bottom:none; }
        .fl-details-table button:focus-visible,.fl-details-table a:focus-visible,.fl-view-toggle:focus-visible,.fl-select-all:focus-within { outline:2px solid #7f9fff; outline-offset:2px; }
        .fl-detail-name { display:flex; align-items:center; gap:9px; min-width:0; color:#fff; text-decoration:none; }
        .fl-detail-name span:last-child { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .fl-detail-meta { white-space:nowrap; color:rgba(255,255,255,0.55); }
        .fl-detail-button { color:inherit; background:transparent; border:none; cursor:pointer; font:inherit; padding:0; text-align:left; }
        .fl-view-toggle,.fl-select-all { position:relative; display:inline-flex; align-items:center; justify-content:center; width:38px; height:38px; flex:0 0 38px; border:1px solid rgba(255,255,255,0.10); border-radius:9px; background:rgba(255,255,255,0.04); color:#b8c4ff; cursor:pointer; transition:background .2s,border-color .2s; }
        .fl-view-toggle:hover,.fl-select-all:hover { background:rgba(91,110,232,0.18); border-color:rgba(91,110,232,0.3); }
        .fl-toolbar-tooltip { position:absolute; top:calc(100% + 7px); left:0; z-index:60; padding:6px 9px; border-radius:7px; border:1px solid rgba(255,255,255,0.12); background:#191933; color:#dce2ff; font-size:11px; font-weight:500; line-height:1.3; white-space:nowrap; opacity:0; visibility:hidden; pointer-events:none; transition:opacity .15s; }
        @media (hover:hover) { .fl-view-toggle:hover .fl-toolbar-tooltip,.fl-select-all:hover .fl-toolbar-tooltip { opacity:1; visibility:visible; } }
        .fl-view-toggle:focus-visible .fl-toolbar-tooltip,.fl-select-all:has(input:focus-visible) .fl-toolbar-tooltip { opacity:1; visibility:visible; }
        .fl-selection-actions { display:flex; align-items:center; gap:8px; flex-wrap:wrap; min-width:0; }
        .fl-search-wrap .smart-file-search-icon { pointer-events:none; width:16px; height:16px; }
        .fl-search-wrap .smart-file-search-results { background:#111129; border-color:rgba(255,255,255,0.12); overflow:hidden; z-index:40; }
        .fl-search-wrap .smart-file-search-results button { border-color:rgba(255,255,255,0.06); min-width:0; }
        .fl-search-wrap .smart-file-search-results button:hover { background:rgba(91,110,232,0.15); }
        .fl-search-wrap .smart-file-search-results p { color:rgba(255,255,255,0.7); overflow-wrap:anywhere; }
        .fl-mobile-scroll-controls,.fl-mobile-move { display:none; }
        @media (max-width:767px) {
          .fl-mobile-scroll-controls { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:10px; color:rgba(255,255,255,0.55); font-size:11px; }
          .fl-mobile-scroll-controls button { min-width:40px; min-height:36px; border:1px solid rgba(255,255,255,0.12); background:rgba(91,110,232,0.12); color:#b8c4ff; border-radius:8px; cursor:pointer; font-size:16px; }
          .fl-mobile-move { display:block; color:#b8c4ff; background:#191933; border:1px solid rgba(91,110,232,0.35); border-radius:8px; padding:8px; font:inherit; font-size:12px; max-width:100%; }
          .fl-library-content { padding:18px 16px !important; min-width:0; }
          .fl-page .fl-topbar { padding:12px 16px !important; }
          .fl-topbar-controls { width:100%; min-width:0; gap:8px !important; }
          .fl-search-wrap { flex:1 1 100px; min-width:100px !important; }
          .fl-search-wrap input { padding-left:34px !important; padding-right:10px !important; font-size:12px !important; }
          .fl-selection-actions { order:1; flex-basis:100%; }
          .fl-selection-actions .fl-mobile-move { min-width:0; }
          .fl-view-toggle,.fl-select-all { width:38px; height:38px; flex-basis:38px; }
        }
        /* checkbox */
        .fl-checkbox { accent-color: #5B6EE8; }

        /* search input override */
        .fl-search-wrap input {
          background: rgba(255,255,255,0.05);
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 100px;
          color: #fff;
          font-family: 'DM Sans', sans-serif;
          font-size: 13px;
          padding: 8px 16px 8px 38px;
          outline: none;
          width: 100%;
          transition: border-color .2s;
        }
        .fl-search-wrap input::placeholder { color: rgba(255,255,255,0.25); }
        .fl-search-wrap input:focus { border-color: #5B6EE8; }

        .fl-clear-search { position:absolute; right:3px; top:50%; transform:translateY(-50%); width:30px; height:30px; display:flex; align-items:center; justify-content:center; background:transparent; border:0; color:#9baeff; border-radius:50%; cursor:pointer; }
        .fl-clear-search:hover,.fl-clear-search:focus-visible { background:rgba(91,110,232,.18); }
        .fl-search-wrap:has(.fl-clear-search) input { padding-right:34px !important; }
        /* create folder input */
        .fl-folder-input {
          background: rgba(255,255,255,0.06);
          border: 1px solid rgba(245,166,35,0.4);
          border-radius: 10px;
          color: #fff;
          font-family: 'DM Sans', sans-serif;
          font-size: 13px;
          padding: 8px 14px;
          outline: none;
          transition: all .2s;
          width: 180px;
        }
        .fl-folder-input:focus {
          border-color: rgba(245,166,35,0.7);
          box-shadow: 0 0 0 3px rgba(245,166,35,0.12);
        }
        .fl-folder-input::placeholder { color: rgba(255,255,255,0.25); }

        @keyframes fadeSlideDown {
          from { opacity: 0; transform: translateY(-6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .fl-folder-create-row { animation: fadeSlideDown .2s ease forwards; }
      `}</style>

      <div
        className="fl-page"
        style={{
          display: "flex", height: "100vh", overflow: "hidden",
          background: "#07071a", color: "#fff", position: "relative",
        }}
      >
        {/* Ambient blobs */}
        <div className="fl-blob" style={{ position:"fixed", width:320, height:320, borderRadius:"50%", background:"rgba(91,110,232,0.08)", filter:"blur(80px)", top:-60, left:220, animationDuration:"9s", pointerEvents:"none", zIndex:0 }} />
        <div className="fl-blob" style={{ position:"fixed", width:240, height:240, borderRadius:"50%", background:"rgba(123,94,167,0.06)", filter:"blur(70px)", bottom:60, right:60, animationDuration:"13s", animationDelay:"4s", pointerEvents:"none", zIndex:0 }} />

        <MobileHeaderNav />
        <Sidebar />

        <div style={{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden", position:"relative", zIndex:1, minWidth:0 }} className="studi-student-surface pt-14 md:pt-0">

          <StudentBreadcrumb items={[{label:"File Library"}]}/>
          {/* ── Top bar ── */}
          <div className="fl-topbar" style={{
            display:"flex", alignItems:"center", justifyContent:"space-between",
            padding:"16px 28px",
            borderBottom:"1px solid rgba(255,255,255,0.05)",
            background:"rgba(7,7,26,0.85)", backdropFilter:"blur(12px)",
            position:"relative", flexShrink:0, zIndex:20,
            gap: 12, flexWrap: "wrap",
          }}>
            {/* Left: title + count */}
            <div>
              <h1 style={{ fontFamily:"'Syne', sans-serif", fontSize:20, fontWeight:800, color:"#fff", margin:0 }}>
                File Library
              </h1>
              <p style={{ fontSize:12, color:"rgba(255,255,255,0.35)", margin:"2px 0 0" }}>
                {searching ? `${filteredFiles.length} of ${files.length} files` : `${files.length} file${files.length !== 1 ? "s" : ""}`}
              </p>
            </div>

            {/* Right: controls */}
            <div className="fl-topbar-controls" style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>

              <button type="button" className="fl-view-toggle"
                aria-label={viewMode==="grid"?"Switch to Details view":"Switch to Grid view"}
                onClick={()=>changeView(viewMode==="grid"?"details":"grid")}>
                {viewMode==="grid"?<svg width="17" height="17" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="1" y="1" width="6" height="6" rx="1"/><rect x="9" y="1" width="6" height="6" rx="1"/><rect x="1" y="9" width="6" height="6" rx="1"/><rect x="9" y="9" width="6" height="6" rx="1"/></svg>:<svg width="17" height="17" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2 3h12M2 8h12M2 13h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>}
                <span className="fl-toolbar-tooltip" aria-hidden="true">{viewMode==="grid"?"Grid view · Switch to Details":"Details view · Switch to Grid"}</span>
              </button>
              {/* Compact Select All control; selection behavior is unchanged. */}
              <label className="fl-select-all">
                <input
                  type="checkbox"
                  className="fl-checkbox"
                  aria-label="Select all visible files"
                  checked={selectedFiles.size === filteredFiles.length && filteredFiles.length > 0 && filteredFiles.every(file=>selectedFiles.has(file.id))}
                  onChange={(e) => handleSelectAll(e.target.checked)}
                  style={{ width:16, height:16, cursor:"pointer", margin:0 }}
                />
                <span className="fl-toolbar-tooltip" aria-hidden="true">Select All</span>
              </label>

              {selectedFiles.size>0 && <div className="fl-selection-actions">
              {selectedFiles.size===1 && folders.length>0 && (
                <select className="fl-mobile-move" aria-label="Move selected file" value="" disabled={isMoving||isDeleting}
                  onChange={e=>{const destination=e.target.value;if(!destination)return;const id=Array.from(selectedFiles)[0];void handleDropOnFolder(destination==="__root__"?null:destination,id)}}>
                  <option value="">{isMoving?"Moving…":"Move to…"}</option>
                  <option value="__root__">File Library (root)</option>
                  {folders.map(folder=><option key={folder.id} value={folder.id}>{folder.name}</option>)}
                </select>
              )}
              {/* Delete selected */}
              {selectedFiles.size > 0 && (
                <button
                  onClick={handleDeleteSelected}
                  disabled={isDeleting || isMoving}
                  style={{
                    padding:"6px 14px", borderRadius:8, fontSize:12, fontWeight:600,
                    color:"#ff8f8f", background:"rgba(255,107,107,0.1)",
                    border:"1px solid rgba(255,107,107,0.25)",
                    cursor:"pointer", fontFamily:"inherit", transition:"all .2s",
                  }}
                >
                  {isDeleting ? "Deleting…" : `Delete (${selectedFiles.size})`}
                </button>
              )}

              </div>}

              {/* Search */}
              <div className="fl-search-wrap" style={{ position:"relative", minWidth:200 }}>
                <Search className="smart-file-search-icon" aria-hidden="true" style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)",color:"rgba(255,255,255,.45)"}}/>
                <input type="text" value={searchQuery} onChange={e=>handleSearchChange(e.target.value)} placeholder="Search files" aria-label="Search files and folders" onKeyDown={e=>{if(e.key==="Escape")handleSearchChange("")}} style={{paddingRight:searchQuery?36:12}}/>
                {searchQuery && <button type="button" className="fl-clear-search" aria-label="Clear search" title="Clear search" onClick={()=>handleSearchChange("")}><X size={15}/></button>}
              </div>

              {/* Hidden FileUploadButton — triggered programmatically */}
              <div style={{ display:"none" }}>
                <FileUploadButton onFileAdd={handleFileAdd} ref={fileInputTriggerRef} />
              </div>

              {/* + dropdown button */}
              <AddButton
                onAddFile={() => setShowUploadTrigger(true)}
                onAddFolder={() => setShowCreateFolder(true)}
              />
            </div>
          </div>

          {/* ── Folder create row ── */}
          {showCreateFolder && (
            <div className="fl-folder-create-row" style={{
              display:"flex", alignItems:"center", gap:10,
              padding:"12px 28px",
              borderBottom:"1px solid rgba(255,255,255,0.05)",
              background:"rgba(245,166,35,0.04)",
            }}>
              <FolderIcon size={22} />
              <input
                autoFocus
                className="fl-folder-input"
                placeholder="Folder name…"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCreateFolder()
                  if (e.key === "Escape") { setShowCreateFolder(false); setNewFolderName("") }
                }}
              />
              <button
                suppressHydrationWarning
                onClick={handleCreateFolder}
                style={{
                  padding:"8px 16px", borderRadius:8, fontSize:12, fontWeight:700,
                  color:"#fff", background:"rgba(245,166,35,0.25)",
                  border:"1px solid rgba(245,166,35,0.4)",
                  cursor:"pointer", fontFamily:"inherit",
                }}
              >
                Create
              </button>
              <button
                suppressHydrationWarning
                onClick={() => { setShowCreateFolder(false); setNewFolderName("") }}
                style={{
                  padding:"8px 12px", borderRadius:8, fontSize:12, fontWeight:600,
                  color:"rgba(255,255,255,0.4)", background:"transparent",
                  border:"1px solid rgba(255,255,255,0.1)",
                  cursor:"pointer", fontFamily:"inherit",
                }}
              >
                Cancel
              </button>
              <span style={{ fontSize:11, color:"rgba(255,255,255,0.25)" }}>
                Press Enter to create · Esc to cancel
              </span>
            </div>
          )}

          {/* ── Main content ── */}
          <div className="fl-library-content" style={{ flex:1, overflowY:"auto", padding:"24px 28px" }}>

            {!isLoading && !searching && folders.length>0 && <p className="fl-touch-hint" style={{display:"none",fontSize:11,color:"rgba(255,255,255,0.45)",margin:"0 0 12px"}}>Drag the dotted grip to a folder or root files. You can also select a file and use Move to.</p>}
            {isLoading ? (
              <div style={{ display:"flex", alignItems:"center", justifyContent:"center", height:200, color:"rgba(255,255,255,0.35)", fontSize:14 }}>
                Loading files…
              </div>
            ) : searching && filteredFiles.length===0 && visibleFolders.length===0 ? (
              <div role="status" style={{textAlign:"center",padding:"48px 12px",color:"rgba(255,255,255,.55)",fontSize:13}}>No matching files or folders.<br/><button type="button" onClick={()=>handleSearchChange("")} style={{marginTop:12,color:"#9baeff",background:"transparent",border:0,cursor:"pointer",font:"inherit"}}>Clear search</button></div>
            ) : viewMode === "details" ? (
              <FileDetailsView files={filteredFiles} folders={visibleFolders} selectedFiles={selectedFiles} expandedFolders={visibleExpanded}
                onToggleSelection={handleToggleFile} onToggleFolder={toggleFolderExpand} onDeleteFolder={handleDeleteFolder}
                onMove={handleDropOnFolder}/>
            ) : (
              <>

                {/* ── Folders section ── */}
                {visibleFolders.length > 0 && (
                  <div style={{ marginBottom:32 }}>
                    <div style={{ fontSize:10, fontWeight:700, color:"rgba(255,255,255,0.3)", textTransform:"uppercase", letterSpacing:"1.5px", marginBottom:14 }}>
                      Folders ({visibleFolders.length})
                    </div>
                    <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(130px, 1fr))", gap:12, marginBottom: visibleExpanded.size > 0 ? 20 : 0 }}>
                      {visibleFolders.map((folder) => {
                        const folderFileCount = getFilesInFolderLocal(folder.id).length
                        const isDragOver = dragOverFolderId === folder.id
                        return (
                          <div
                            key={folder.id}
                            className="fl-folder-card"
                            data-library-drop={folder.id}
                            onClick={() => toggleFolderExpand(folder.id)}
                            onDragOver={(e) => { e.preventDefault(); setDragOverFolderId(folder.id) }}
                            onDragLeave={() => setDragOverFolderId(null)}
                            onDrop={(e) => {
                              e.preventDefault()
                              setDragOverFolderId(null)
                              const fileId = e.dataTransfer.getData("text/plain")
                              if (fileId) handleDropOnFolder(folder.id, fileId)
                            }}
                            style={{
                              borderColor: isDragOver ? "rgba(91,110,232,0.6)" : undefined,
                              background: isDragOver ? "rgba(91,110,232,0.15)" : undefined,
                            }}
                          >
                            {/* 3D folder icon */}
                            <FolderIcon size={52} color={folder.color} />

                            <div>
                              <p style={{ fontSize:13, fontWeight:700, color:"#fff", margin:0, wordBreak:"break-word" }}>
                                {folder.name}
                              </p>
                              <p style={{ fontSize:11, color:"rgba(255,255,255,0.35)", margin:"3px 0 0" }}>
                                {folderFileCount} item{folderFileCount !== 1 ? "s" : ""}
                              </p>
                            </div>

                            {/* Delete button */}
                            <button
                              onClick={(e) => { e.stopPropagation(); handleDeleteFolder(folder.id) }}
                              style={{
                                position:"absolute", top:8, right:8,
                                width:20, height:20, borderRadius:6,
                                background:"rgba(255,107,107,0.15)",
                                border:"1px solid rgba(255,107,107,0.3)",
                                color:"#ff8f8f", fontSize:12,
                                display:"flex", alignItems:"center", justifyContent:"center",
                                cursor:"pointer", opacity:0.6, transition:"opacity .2s",
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.opacity = "1")}
                              onMouseLeave={(e) => (e.currentTarget.style.opacity = "0.6")}
                              title="Delete folder"
                            >
                              ×
                            </button>

                            {/* Expand indicator */}
                            <div style={{
                              position:"absolute", bottom:8, right:10,
                              fontSize:10, color:"rgba(255,255,255,0.2)",
                              display:"flex", alignItems:"center", gap:3,
                            }}>
                              <svg width="10" height="10" viewBox="0 0 10 10" fill="none"
                                style={{ transform: visibleExpanded.has(folder.id) ? "rotate(180deg)" : "rotate(0deg)", transition:"transform .2s" }}>
                                <path d="M2 3.5l3 3 3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </div>
                          </div>
                        )
                      })}
                    </div>

                    {/* Expanded folder contents */}
                    {visibleFolders.map((folder) => {
                      const folderFiles = getFilesInFolderLocal(folder.id)
                      return visibleExpanded.has(folder.id) && folderFiles.length > 0 ? (
                        <div key={`expanded-${folder.id}`} style={{ marginBottom:20 }}>
                          <div style={{ fontSize:11, fontWeight:600, color:"rgba(255,255,255,0.4)", marginBottom:10, display:"flex", alignItems:"center", gap:6 }}>
                            <FolderIcon size={14} color={folder.color} />
                            {folder.name}
                          </div>
                          <DarkFileGrid 
                            files={folderFiles} 
                            selectedFiles={selectedFiles} 
                            onToggleSelection={handleToggleFile}
                            onDragStart={(fileId) => fileId}
                            onTouchMove={visibleFolders.length>0 ? handleDropOnFolder : undefined}
                          />
                        </div>
                      ) : null
                    })}
                  </div>
                )}

                {/* ── Files section (root level) ── */}
                {(() => {
                  const rootFiles = getRootFiles()
                  const totalFiles = filteredFiles.length
                  
                  if (totalFiles === 0 && visibleFolders.length === 0) {
                    return (
                      <div style={{ display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", height:300, gap:16, color:"rgba(255,255,255,0.3)" }}>
                        <svg width="48" height="48" viewBox="0 0 48 48" fill="none" opacity="0.4">
                          <rect x="8" y="8" width="32" height="32" rx="6" stroke="currentColor" strokeWidth="2" />
                          <path d="M16 24h16M16 18h16M16 30h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        </svg>
                        <p style={{ fontSize:14 }}>No files yet. Hit the + button to upload!</p>
                      </div>
                    )
                  }
                  
                  if (rootFiles.length === 0 && visibleFolders.length === 0) return null
                  
                  return (
                    <div
                      data-library-drop="__root__"
                      onDragOver={(e) => { e.preventDefault(); setDragOverFolderId("__root__") }}
                      onDragLeave={() => setDragOverFolderId(null)}
                      onDrop={(e) => {
                        e.preventDefault()
                        setDragOverFolderId(null)
                        const fileId = e.dataTransfer.getData("text/plain")
                        if (fileId) handleDropOnFolder(null, fileId)
                      }}
                      style={{
                        padding: dragOverFolderId === "__root__" ? 12 : 0,
                        borderRadius: 12,
                        border: dragOverFolderId === "__root__" ? "2px dashed rgba(91,110,232,0.4)" : "none",
                        background: dragOverFolderId === "__root__" ? "rgba(91,110,232,0.05)" : "transparent",
                        transition: "all .2s",
                      }}
                    >
                      {visibleFolders.length > 0 && (
                        <div style={{ fontSize:10, fontWeight:700, color:"rgba(255,255,255,0.3)", textTransform:"uppercase", letterSpacing:"1.5px", marginBottom:14 }}>
                          Files ({rootFiles.length}){rootFiles.length===0?" · Drop files here":""}
                        </div>
                      )}
                      <DarkFileGrid
                        files={rootFiles}
                        selectedFiles={selectedFiles}
                        onToggleSelection={handleToggleFile}
                        onDragStart={(fileId) => fileId}
                            onTouchMove={visibleFolders.length>0 ? handleDropOnFolder : undefined}
                      />
                    </div>
                  )
                })()}

              </>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

// ─── Dark File Grid ───────────────────────────────────────────────────────────
function DarkFileGrid({
  files,
  selectedFiles,
  onToggleSelection,
  onDragStart,
  onTouchMove,
}: {
  files: StudyFile[]
  selectedFiles: Set<string>
  onToggleSelection: (id: string) => void
  onDragStart?: (fileId: string) => void
  onTouchMove?: (folderId:string|null,fileId:string)=>void
}) {
  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return "0 B"
    const k = 1024
    const sizes = ["B", "KB", "MB"]
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + " " + sizes[i]
  }

  // File type color accent
  const getFileAccent = (fileName: string) => {
    const ext = fileName.split(".").pop()?.toLowerCase() ?? ""
    if (ext === "pdf") return "#f1948a"
    if (ext === "txt") return "#7f9fff"
    if (ext === "doc" || ext === "docx") return "#5dade2"
    return "#FFD43B"
  }

  return (
    <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(160px, 1fr))", gap:14 }}>
      {files.map((file) => {
        const selected = selectedFiles.has(file.id)
        const accent = getFileAccent(file.fileName)
        return (
          <div 
            key={file.id} 
            style={{ position:"relative" }}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData("text/plain", file.id)
              e.dataTransfer.effectAllowed = "move"
              onDragStart?.(file.id)
            }}
          >
            <Link href={`/file-library/${file.id}`} prefetch={false} style={{ textDecoration:"none" }}>
              <div
                className={`fl-file-card${selected ? " selected" : ""}`}
                style={{ borderTopColor: selected ? "rgba(91,110,232,0.5)" : `${accent}30`, cursor:"grab" }}
              >
                {/* File icon with type accent */}
                <div style={{
                  width:52, height:52, borderRadius:14,
                  background:`linear-gradient(135deg, ${accent}cc, ${accent}88)`,
                  display:"flex", alignItems:"center", justifyContent:"center",
                  fontSize:24, flexShrink:0,
                  boxShadow:`0 4px 12px ${accent}30`,
                }}>
                  📄
                </div>
                <div style={{ textAlign:"center", width:"100%" }}>
                  <div style={{ fontSize:12, fontWeight:600, color:"#fff", marginBottom:4, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>
                    {file.displayName || file.fileName}
                  </div>
                  <div style={{ fontSize:11, color:"rgba(255,255,255,0.35)" }}>
                    {formatFileSize(file.fileSize)}
                  </div>
                </div>
              </div>
            </Link>
            {onTouchMove && <div className="fl-grid-touch-grip"><TouchFileDrag fileId={file.id} name={file.displayName||file.fileName} onMove={onTouchMove} onSelect={()=>onToggleSelection(file.id)}/></div>}

            {/* Checkbox */}
            <div
              style={{
                position:"absolute", top:10, left:10,
                width:20, height:20, borderRadius:6,
                background: selected ? "#5B6EE8" : "rgba(0,0,0,0.55)",
                border: selected ? "1.5px solid #5B6EE8" : "1.5px solid rgba(255,255,255,0.2)",
                display:"flex", alignItems:"center", justifyContent:"center",
                cursor:"pointer", transition:"all .15s",
                backdropFilter:"blur(4px)",
              }}
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggleSelection(file.id) }}
            >
              {selected && (
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M1.5 5l2.5 2.5 4.5-5" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

type LibrarySortKey = "name" | "modified" | "type" | "size"
function FileDetailsView({files,folders,selectedFiles,expandedFolders,onToggleSelection,onToggleFolder,onDeleteFolder,onMove}:{
 files:StudyFile[]; folders:Folder[]; selectedFiles:Set<string>; expandedFolders:Set<string>;
 onToggleSelection:(id:string)=>void; onToggleFolder:(id:string)=>void; onDeleteFolder:(id:string)=>void;
 onMove:(folderId:string|null,fileId:string)=>void
}) {
 const [sortKey,setSortKey]=useState<LibrarySortKey>("name")
 const [direction,setDirection]=useState<"asc"|"desc">("asc")
 const [dropTarget,setDropTarget]=useState<string|null>(null)
 const scrollRef=useRef<HTMLDivElement>(null)
 const [canDrag,setCanDrag]=useState(false)
 useEffect(()=>{const mq=window.matchMedia("(min-width: 768px) and (pointer: fine)");const update=()=>setCanDrag(mq.matches);update();mq.addEventListener("change",update);return()=>mq.removeEventListener("change",update)},[])
 const {root,groups}=groupLibraryFiles(files,folders)
 const sort=(key:LibrarySortKey)=>{if(sortKey===key)setDirection(d=>d==="asc"?"desc":"asc");else{setSortKey(key);setDirection(key==="modified"?"desc":"asc")}}
 const date=(value:Date)=>value instanceof Date&&Number.isFinite(value.getTime())?value.toLocaleString(undefined,{year:"numeric",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):"—"
 const fileRows=(items:StudyFile[],nested=false)=>sortLibraryItems(items.map(file=>({file,name:file.displayName||file.fileName,modified:file.lastModified||file.uploadedAt,type:libraryFileType(file),size:file.fileSize})),sortKey,direction).map(item=>{
  const file=item.file,selected=selectedFiles.has(file.id),accent=item.type==="PDF document"?"#f1948a":item.type==="Word document"?"#5dade2":"#7f9fff"
  return <tr key={file.id} draggable={canDrag} onDragStart={e=>{e.dataTransfer.setData("text/plain",file.id);e.dataTransfer.effectAllowed="move"}} style={{background:selected?"rgba(91,110,232,0.13)":undefined}}>
    <td style={{width:36}}><div style={{display:"flex",alignItems:"center",gap:5}}><input type="checkbox" className="fl-checkbox" checked={selected} onChange={()=>onToggleSelection(file.id)} aria-label={"Select "+item.name}/>{folders.length>0 && <TouchFileDrag fileId={file.id} name={item.name} onMove={onMove} onSelect={()=>onToggleSelection(file.id)}/>}</div></td>
    <td style={{maxWidth:0,width:"44%",paddingLeft:nested?32:12}}><Link className="fl-detail-name" href={"/file-library/"+file.id} prefetch={false} title={item.name}><span style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:26,height:28,borderRadius:7,flexShrink:0,background:accent+"33",fontSize:15}}>📄</span><span>{item.name}</span></Link></td>
    <td className="fl-detail-meta">{date(item.modified)}</td><td className="fl-detail-meta">{item.type}</td><td className="fl-detail-meta" style={{textAlign:"right",fontVariantNumeric:"tabular-nums"}}>{librarySize(item.size)}</td><td/>
  </tr>
 })
 const folderRows=sortLibraryItems(folders.map(folder=>({folder,name:folder.name,modified:folder.updatedAt,type:"File folder"})),sortKey,direction)
 const drop=(id:string|null,e:DragEvent)=>{e.preventDefault();setDropTarget(null);const fileId=e.dataTransfer.getData("text/plain");if(files.some(file=>file.id===fileId&&(file.folderId||null)!==id))onMove(id,fileId)}
 return <div style={{minWidth:0,maxWidth:"100%"}}>
  <div className="fl-mobile-scroll-controls">
    <span>Swipe or use arrows to view all columns</span>
    <div style={{display:"flex",gap:6,flexShrink:0}}>
      <button type="button" aria-label="Scroll details left" onClick={()=>scrollRef.current?.scrollBy({left:-240,behavior:"smooth"})}>‹</button>
      <button type="button" aria-label="Scroll details right" onClick={()=>scrollRef.current?.scrollBy({left:240,behavior:"smooth"})}>›</button>
    </div>
  </div>
  <div ref={scrollRef} className="fl-details-scroll" tabIndex={0} aria-label="Scrollable file details"><table className="fl-details-table">
  <thead><tr><th aria-label="Selection"/>{([{key:"name",label:"Name"},{key:"modified",label:"Date modified"},{key:"type",label:"Type"},{key:"size",label:"Size"}] as const).map(column=><th key={column.key} aria-sort={sortKey===column.key?(direction==="asc"?"ascending":"descending"):"none"} style={{textAlign:column.key==="size"?"right":"left",whiteSpace:"nowrap"}}><button type="button" className="fl-detail-button" onClick={()=>sort(column.key)}>{column.label}{sortKey===column.key?(direction==="asc"?" ↑":" ↓"):""}</button></th>)}<th aria-label="Actions"/></tr></thead>
  <tbody>
   {folderRows.map(item=>{
    const folder=item.folder,children=groups.get(folder.id)||[],expanded=expandedFolders.has(folder.id)
    return <Fragment key={folder.id}>
     <tr data-library-drop={folder.id} onDragOver={e=>{e.preventDefault();setDropTarget(folder.id)}} onDragLeave={()=>setDropTarget(null)} onDrop={e=>drop(folder.id,e)} style={{background:dropTarget===folder.id?"rgba(91,110,232,0.2)":undefined}}>
      <td/><td style={{maxWidth:0,width:"44%"}}><button type="button" className="fl-detail-name fl-detail-button" title={folder.name} aria-expanded={expanded} onClick={()=>onToggleFolder(folder.id)} style={{width:"100%",color:"#fff"}}><span style={{color:"#a9a9be",width:9,flexShrink:0}}>{expanded?"⌄":"›"}</span><FolderIcon size={25} color={folder.color}/><span>{folder.name} <small style={{color:"rgba(255,255,255,0.35)"}}>({children.length})</small></span></button></td>
      <td className="fl-detail-meta">{date(item.modified)}</td><td className="fl-detail-meta">File folder</td><td className="fl-detail-meta" style={{textAlign:"right"}}>—</td><td><button type="button" title="Delete folder" aria-label={"Delete folder "+folder.name} onClick={()=>onDeleteFolder(folder.id)} style={{background:"rgba(255,107,107,0.1)",border:"1px solid rgba(255,107,107,0.25)",color:"#ff8f8f",borderRadius:6,width:22,height:22,cursor:"pointer"}}>×</button></td>
     </tr>
     {expanded&&(children.length?fileRows(children,true):<tr><td/><td colSpan={5} style={{paddingLeft:44,color:"rgba(255,255,255,0.35)"}}>Empty folder</td></tr>)}
    </Fragment>
   })}
   {folders.length>0&&<tr data-library-drop="__root__" onDragOver={e=>{e.preventDefault();setDropTarget("__root__")}} onDragLeave={()=>setDropTarget(null)} onDrop={e=>drop(null,e)} style={{background:dropTarget==="__root__"?"rgba(91,110,232,0.2)":undefined}}><td colSpan={6} style={{fontSize:10,fontWeight:700,letterSpacing:".8px",color:"rgba(255,255,255,0.38)"}}>ROOT FILES ({root.length}) · DROP HERE TO MOVE OUT OF A FOLDER</td></tr>}
   {fileRows(root)}
   {!files.length&&!folders.length&&<tr><td colSpan={6} style={{padding:32,textAlign:"center",color:"rgba(255,255,255,0.35)"}}>No files yet. Hit the + button to upload!</td></tr>}
  </tbody>
 </table></div></div>
}
