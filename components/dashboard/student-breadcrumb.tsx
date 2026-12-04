"use client"

import Link from "next/link"

type Crumb = { label: string; href?: string }
export default function StudentBreadcrumb({ items = [], interactive = true }: { items?: Crumb[]; interactive?: boolean }) {
  const trail: Crumb[] = [{label:"Dashboard",href:"/dashboard"}, ...items]
  return <nav aria-label="Breadcrumb" style={{display:"flex",alignItems:"center",gap:6,minWidth:0,maxWidth:"100%",fontFamily:"'DM Sans', 'Segoe UI', sans-serif",fontSize:11,lineHeight:1.5,flexWrap:"wrap"}}>
    {trail.map((item,i)=>{
      const current=i===trail.length-1
      return <span key={i} style={{display:"inline-flex",alignItems:"center",gap:6,minWidth:0,maxWidth:"100%"}}>
        {i>0&&<span aria-hidden="true" style={{color:"rgba(255,255,255,0.3)"}}>›</span>}
        {!current&&interactive&&item.href ? <Link href={item.href} style={{color:"rgba(255,255,255,0.5)",textDecoration:"none",overflowWrap:"anywhere"}}>{item.label}</Link> : <span aria-current={current?"page":undefined} style={{color:current?"#9baeff":"rgba(255,255,255,0.5)",fontWeight:current?600:400,overflowWrap:"anywhere"}}>{item.label}</span>}
      </span>
    })}
  </nav>
}
