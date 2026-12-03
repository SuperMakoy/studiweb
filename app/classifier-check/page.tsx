import { notFound } from "next/navigation"
import ClassifierCheck from "./classifier-check-client"
export const dynamic="force-dynamic"
export default function Page(){
  if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="studi-adviser-demo"||
     process.env.GCP_PROJECT_ID!=="studi-testing"||process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!=="studi-testing")notFound()
  return <ClassifierCheck/>
}
