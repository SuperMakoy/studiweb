"use client"

import { Fragment, useEffect, useRef, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/hooks/use-auth"

export default function StudentSessionGuard({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const router = useRouter()
  const content = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!loading && !user) router.replace("/")
  }, [loading, user, router])

  useEffect(() => {
    // A browser may restore a page from its back/forward cache with old React state.
    // Hide the cached private UI before it is frozen; reinitialize auth on restore.
    const onHide = (event: PageTransitionEvent) => {
      if (event.persisted && content.current) content.current.style.display = "none"
    }
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      // Never restart paid/limited quiz generation just because history was restored.
      if (window.location.pathname.startsWith("/quiz/")) window.location.replace("/dashboard")
      else window.location.reload()
    }
    window.addEventListener("pagehide", onHide)
    window.addEventListener("pageshow", onShow)
    return () => {
      window.removeEventListener("pagehide", onHide)
      window.removeEventListener("pageshow", onShow)
    }
  }, [])

  if (loading || !user) {
    return <div role="status" style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#07071a", color: "#a9b7ff", fontSize: 14 }}>{loading ? "Checking session…" : "Redirecting…"}</div>
  }

  // A different account must never inherit an earlier student's mounted page state.
  return <div ref={content} style={{ display: "contents" }}><Fragment key={user.uid}>{children}</Fragment></div>
}
