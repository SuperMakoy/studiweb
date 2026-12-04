import Link from "next/link"

export default function StudentLoading({ label = "Loading STUDI…", detail, backHref }: { label?: string; detail?: string; backHref?: string }) {
  return (
    <div className="studi-loading-screen" role="status" aria-live="polite">
      <div className="studi-loading-inner">
        <div className="studi-loading-brand">STU<span>DI</span></div>
        <div className="studi-loading-ring" aria-hidden="true"/>
        <div className="studi-loading-title">{label}</div>
        {detail && <p>{detail}</p>}
        {backHref && <Link href={backHref} prefetch={false} className="studi-loading-back">← Back to File Library</Link>}
      </div>
    </div>
  )
}
