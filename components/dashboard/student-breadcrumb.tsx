"use client"

import Link from "next/link"
import type { ReactNode } from "react"

type Crumb = { label: string; href?: string }
export default function StudentBreadcrumb({ items = [], interactive = true, trailing }: { items?: Crumb[]; interactive?: boolean; trailing?: ReactNode }) {
  const trail: Crumb[] = [{label:"Dashboard",href:"/dashboard"}, ...items]
  return <div className="studi-breadcrumb-bar">
    <nav aria-label="Breadcrumb" className="studi-breadcrumb-trail">
    {trail.map((item,i)=>{
      const current=i===trail.length-1
      return <span key={i} style={{display:"inline-flex",alignItems:"center",gap:6,minWidth:0,maxWidth:"100%"}}>
        {i>0&&<span aria-hidden="true" style={{color:"rgba(255,255,255,0.3)"}}>›</span>}
        {!current&&interactive&&item.href ? <Link href={item.href} style={{color:"rgba(255,255,255,0.5)",textDecoration:"none",overflowWrap:"anywhere"}}>{item.label}</Link> : <span aria-current={current?"page":undefined} style={{color:current?"#9baeff":"rgba(255,255,255,0.5)",fontWeight:current?600:400,overflowWrap:"anywhere"}}>{item.label}</span>}
      </span>
    })}
    </nav>
    {trailing && <div className="studi-breadcrumb-trailing">{trailing}</div>}
  </div>
}
