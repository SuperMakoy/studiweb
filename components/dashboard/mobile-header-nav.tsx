"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { logoutStudent } from "@/lib/student-session"
import { useAuth } from "@/hooks/use-auth"

export default function MobileHeaderNav() {
  const pathname = usePathname()
  const { user } = useAuth()
  const initial = (user?.displayName?.trim() || user?.email || "U")[0].toUpperCase()

  const navItems = [
    {
      label: "Dashboard",
      href: "/dashboard",
      icon: (
        <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
          <rect x="1" y="1" width="6" height="6" rx="1.5" fill="currentColor" />
          <rect x="9" y="1" width="6" height="6" rx="1.5" fill="currentColor" opacity=".5" />
          <rect x="1" y="9" width="6" height="6" rx="1.5" fill="currentColor" opacity=".5" />
          <rect x="9" y="9" width="6" height="6" rx="1.5" fill="currentColor" opacity=".5" />
        </svg>
      ),
    },
    {
      label: "Files",
      href: "/file-library",
      icon: (
        <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
          <rect x="2" y="2" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.5" />
          <path d="M5 8h6M5 5.5h6M5 10.5h4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      label: "AI Study",
      href: "/study-ai",
      icon: (
        <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
          <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
          <path d="M6 6.5c0-1.1.9-2 2-2s2 .9 2 2c0 1.5-2 2.5-2 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="8" cy="11.5" r=".75" fill="currentColor" />
        </svg>
      ),
    },
    { label: "Profile", href: "/profile", icon: <span style={{width:24,height:24,borderRadius:"50%",background:"linear-gradient(135deg,#5B6EE8,#7b5ea7)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:800,color:"#fff",flexShrink:0}}>{initial}</span> },
  ]

  const handleLogout = async () => {
    try {
      await logoutStudent()
    } catch (error) {
      console.error("Error logging out:", error)
    }
  }

  return (
    <div
      className="md:hidden fixed top-0 left-0 right-0 z-50"
      style={{
        height:56, boxSizing:"border-box",
        background: "#0d0d2b",
        backdropFilter: "blur(12px)",
        borderBottom: "1px solid rgba(255,255,255,0.07)",
      }}
    >
      <div style={{height:"100%",display:"flex",alignItems:"center",justifyContent:"space-between",padding:"0 8px",gap:4}}>
        {/* Logo */}
        <span
          style={{
            fontFamily: "'Syne', sans-serif",
            fontSize: "clamp(15px, 4.5vw, 20px)", flexShrink:0,
            fontWeight: 800,
            color: "#fff",
            letterSpacing: -0.5,
          }}
        >
          STU<span style={{ color: "#7f9fff" }}>DI</span>
        </span>

        {/* Navigation Icons */}
        <div style={{display:"flex",alignItems:"center",gap:2,flexShrink:0}}>
          {navItems.map((item) => {
            const active = pathname === item.href || (item.href === "/file-library" && pathname.startsWith("/file-library/"))
            return (
              <Link
                key={item.href}
                href={item.href}
                style={{
                  width:36, height:40, padding:0, justifyContent:"center", flexShrink:0,
                  borderRadius: 9,
                  color: active ? "#9baeff" : "rgba(255,255,255,0.4)",
                  background: active ? "rgba(91,110,232,0.18)" : "transparent",
                  border: active ? "1px solid rgba(91,110,232,0.25)" : "1px solid transparent",
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  textDecoration: "none",
                  fontSize: 11,
                  fontWeight: 600,
                  transition: "all .2s",
                }}
                title={item.label}
                aria-label={item.label}
                aria-current={active?"page":undefined}
              >
                {item.icon}
              </Link>
            )
          })}
          <button
            onClick={handleLogout}
            style={{
              width:36, height:40, padding:0, justifyContent:"center", flexShrink:0,
              borderRadius: 9,
              color: "rgba(255,107,107,0.7)",
              background: "transparent",
              border: "1px solid transparent",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
            }}
            title="Logout"
            aria-label="Logout"
          >
            <svg width="16" height="16" viewBox="0 0 14 14" fill="none">
              <path
                d="M5 2H2a1 1 0 00-1 1v8a1 1 0 001 1h3M9 10l3-3-3-3M13 7H5"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
}