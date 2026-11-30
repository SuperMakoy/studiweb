import { notFound } from "next/navigation"
import StorageCheckClient from "./storage-check-client"

export const dynamic = "force-dynamic"
export default function StorageCheckPage() {
  if (process.env.VERCEL_ENV !== "preview" ||
      process.env.GCP_PROJECT_ID !== "studi-testing" ||
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== "studi-testing") notFound()
  return <StorageCheckClient />
}
