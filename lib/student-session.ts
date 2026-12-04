"use client"

import { auth } from "@/lib/firebase"

// Replace the protected history entry only after Firebase sign-out succeeds.
export async function logoutStudent() {
  try {
    await auth.signOut()
  } catch (error) {
    console.error("Error signing out:", error)
    window.alert("Logout failed. Please try again.")
    return
  }
  window.location.replace("/")
}
