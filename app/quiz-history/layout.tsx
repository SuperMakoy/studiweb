import type { ReactNode } from "react"
import StudentSessionGuard from "@/components/auth/student-session-guard"

export default function StudentLayout({ children }: { children: ReactNode }) {
  return <StudentSessionGuard>{children}</StudentSessionGuard>
}
