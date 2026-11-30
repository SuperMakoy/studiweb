// Reference policy for offline simulations only. Not an R2 adapter or a
// distributed quota ledger. A trusted server must supply identity, timestamps,
// reconciliation results and provider confirmations when integrating this policy.
export type Limits = {
  fileBytes: number; accountBytes: number; globalBytes: number
  classA: number; classB: number; perMinute: number
}
export const TESTING_LIMITS: Limits = {
  fileBytes: 50_000_000, accountBytes: 100_000_000, globalBytes: 1_000_000_000,
  classA: 100_000, classB: 1_000_000, perMinute: 30,
}
export const PRODUCTION_LIMITS: Limits = {
  fileBytes: 50_000_000, accountBytes: 100_000_000, globalBytes: 7_000_000_000,
  classA: 700_000, classB: 7_000_000, perMinute: 30,
}
type Entry = { owner: string; bytes: number; state: "reserved" | "committed" | "removed" }
type Decision = { ok: boolean; reason: string }
const yes = (): Decision => ({ ok: true, reason: "allowed" })
const no = (reason: string): Decision => ({ ok: false, reason })
const validId = (id: string) => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id)
const validInt = (x: number) => Number.isSafeInteger(x) && x >= 0

// Synchronous in-memory reference model. Admission and reservation are one
// indivisible transition within this instance. NOT safe across server instances.
export class SimulatedQuotaLedger {
  private entries = new Map<string, Entry>()
  private rate = new Map<string, { minute: number; count: number }>()
  private a = 0
  private b = 0
  private uploads = true
  private reads = true
  private healthy = true
  private lastNow = 0
  constructor(private readonly limits: Limits, private readonly period: string,
    private meterValidUntil: number) {
    if (!Object.values(limits).every(x => validInt(x) && x > 0) ||
        !period || !validInt(meterValidUntil)) throw new Error("Invalid quota configuration")
  }

  usage(owner?: string) {
    let reserved = 0, committed = 0
    for (const e of this.entries.values()) {
      if (owner !== undefined && e.owner !== owner) continue
      if (e.state === "reserved") reserved += e.bytes
      if (e.state === "committed") committed += e.bytes
    }
    return { reserved, committed, total: reserved + committed, classA: this.a, classB: this.b }
  }

  // Only a trusted administrator may change these flags in the real adapter.
  setSwitches(uploads: boolean, reads: boolean) {
    this.uploads = uploads; this.reads = reads
  }
  markUnhealthy() { this.healthy = false }

  // Check all gates before incrementing any operation counter. An admitted
  // attempt is never refunded, even if the provider request later fails.
  private admit(owner: string, kind: "A" | "B", period: string, now: number): Decision {
    if (!validId(owner) || !validInt(now) || now < this.lastNow) return no("invalid-context")
    this.lastNow = now
    if (!this.healthy || now > this.meterValidUntil) return no("meter-unverified")
    if (period !== this.period) return no("period-unverified")
    if (kind === "A" && !this.uploads || kind === "B" && !this.reads) return no("disabled")
    if (kind === "A" && this.a >= this.limits.classA || kind === "B" && this.b >= this.limits.classB) return no("operation-budget")
    const minute = Math.floor(now / 60000)
    const previous = this.rate.get(owner)
    const count = previous?.minute === minute ? previous.count : 0
    if (count >= this.limits.perMinute) return no("rate-limit")
    this.rate.set(owner, { minute, count: count + 1 })
    if (kind === "A") this.a++; else this.b++
    return yes()
  }

  reserve(owner: string, id: string, bytes: number, period: string, now: number): Decision {
    if (!validId(owner) || !validId(id) || !validInt(bytes) || bytes === 0) return no("invalid-input")
    if (bytes > this.limits.fileBytes) return no("file-limit")
    if (this.entries.has(id)) return no("duplicate-id")
    if (bytes > this.limits.accountBytes - this.usage(owner).total) return no("account-quota")
    if (bytes > this.limits.globalBytes - this.usage().total) return no("global-quota")
    const decision = this.admit(owner, "A", period, now)
    if (!decision.ok) return decision
    this.entries.set(id, { owner, bytes, state: "reserved" })
    return yes()
  }

  retry(owner: string, id: string, period: string, now: number): Decision {
    const e = this.entries.get(id)
    if (!e || e.owner !== owner || e.state !== "reserved") return no("not-owned-reservation")
    return this.admit(owner, "A", period, now)
  }

  // Trusted provider confirmation, not a browser claim. Keep all reserved
  // bytes on an uncertain/mismatched result, and freeze further admissions.
  confirmUpload(owner: string, id: string, actualBytes: number): Decision {
    const e = this.entries.get(id)
    if (!e || e.owner !== owner || e.state !== "reserved") return no("not-owned-reservation")
    if (!validInt(actualBytes) || actualBytes !== e.bytes) {
      this.markUnhealthy()
      return no("size-mismatch")
    }
    e.state = "committed"
    return yes()
  }

  read(owner: string, id: string, period: string, now: number): Decision {
    const e = this.entries.get(id)
    if (!e || e.owner !== owner || e.state !== "committed") return no("not-owned-file")
    return this.admit(owner, "B", period, now)
  }

  // No capacity is released on cancellation, timeout or a delete request alone.
  // Invoke only after trusted confirmation that the object is absent AND no
  // upload authorization or in-flight request can recreate it.
  confirmRemoved(owner: string, id: string, verifiedAbsentAndQuiescent: boolean): Decision {
    const e = this.entries.get(id)
    if (!e || e.owner !== owner || e.state === "removed") return no("not-owned-file")
    if (!verifiedAbsentAndQuiescent) return no("removal-unverified")
    e.state = "removed"
    return yes()
  }
}
