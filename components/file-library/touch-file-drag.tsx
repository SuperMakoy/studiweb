"use client"

import { useEffect, useRef, type PointerEvent } from "react"

type DragState = { pointerId:number; x:number; y:number; startX:number; startY:number; active:boolean; ghost:HTMLDivElement|null; target:HTMLElement|null; frame:number; scroll:HTMLElement|null }

export default function TouchFileDrag({ fileId, name, onMove, onSelect }: { fileId:string; name:string; onMove:(folderId:string|null,fileId:string)=>void; onSelect:()=>void }) {
  const state=useRef<DragState|null>(null)
  const suppressClick=useRef(false)

  function clear() {
    const s=state.current
    if (!s) return
    cancelAnimationFrame(s.frame)
    s.target?.removeAttribute("data-touch-over")
    s.ghost?.remove()
    state.current=null
  }
  useEffect(()=>()=>clear(),[])

  function locate(s:DragState) {
    const hit=document.elementFromPoint(s.x,s.y)?.closest<HTMLElement>("[data-library-drop]")
    const next=hit && s.scroll?.contains(hit) ? hit : null
    if(next!==s.target){
      s.target?.removeAttribute("data-touch-over")
      s.target=next
      s.target?.setAttribute("data-touch-over","true")
    }
    if(s.ghost){
      const x=Math.max(8,Math.min(s.x+12,window.innerWidth-172))
      const y=Math.max(8,Math.min(s.y-42,window.innerHeight-48))
      s.ghost.style.transform=`translate3d(${x}px,${y}px,0)`
    }
  }

  function tick() {
    const s=state.current
    if(!s?.active)return
    if(s.scroll){
      const rect=s.scroll.getBoundingClientRect()
      if(s.y>=rect.top-16 && s.y<=rect.bottom+16){
        const delta=s.y<rect.top+46?-8:s.y>rect.bottom-46?8:0
        if(delta)s.scroll.scrollTop+=delta
      }
    }
    locate(s)
    s.frame=requestAnimationFrame(tick)
  }

  function down(e:PointerEvent<HTMLButtonElement>) {
    if(e.button!==0||!e.isPrimary||state.current)return
    e.stopPropagation()
    suppressClick.current=false
    e.currentTarget.setPointerCapture(e.pointerId)
    state.current={pointerId:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,active:false,ghost:null,target:null,frame:0,scroll:e.currentTarget.closest<HTMLElement>(".fl-library-content")}
  }
  function move(e:PointerEvent<HTMLButtonElement>) {
    const s=state.current
    if(!s||s.pointerId!==e.pointerId)return
    s.x=e.clientX;s.y=e.clientY
    if(!s.active){
      if(Math.hypot(s.x-s.startX,s.y-s.startY)<8)return
      s.active=true;suppressClick.current=true
      const ghost=document.createElement("div")
      ghost.className="studi-touch-drag-ghost"
      ghost.textContent=name
      document.body.appendChild(ghost)
      s.ghost=ghost
      s.frame=requestAnimationFrame(tick)
    }
    locate(s)
  }
  function up(e:PointerEvent<HTMLButtonElement>) {
    const s=state.current
    if(!s||s.pointerId!==e.pointerId)return
    s.x=e.clientX;s.y=e.clientY
    if(s.active)locate(s)
    const target=s.active?s.target?.dataset.libraryDrop:undefined
    clear()
    if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)
    if(target!==undefined)onMove(target==="__root__"?null:target,fileId)
  }
  function cancel(e:PointerEvent<HTMLButtonElement>) {
    if(state.current?.pointerId===e.pointerId){suppressClick.current=true;clear()}
  }

  return <button type="button" className="studi-touch-file-grip" aria-label={"Drag "+name+" or tap to select"} title="Drag to move · tap to select" draggable={false}
    onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onLostPointerCapture={cancel}
    onDragStart={e=>e.preventDefault()} onContextMenu={e=>e.preventDefault()}
    onClick={e=>{e.preventDefault();e.stopPropagation();if(!suppressClick.current)onSelect();suppressClick.current=false}}>
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      {[5,11].map(x=>[4,8,12].map(y=><circle key={x+":"+y} cx={x} cy={y} r="1.3"/>))}
    </svg>
  </button>
}
