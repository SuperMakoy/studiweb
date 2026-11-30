import "server-only"
import { BackendError } from "@/lib/server-firestore"

type Snapshot = { version: string; state: unknown }
export type LedgerStore = {
  get(id: string): Promise<Snapshot | null>
  commit(records: { id: string; state: object; version: string | null }[]): Promise<boolean>
}
type Limits = { globalBytes: number; accountBytes: number; fileBytes: number; classA: number }
type Global = { schema: 1; used: number; attempts: number; enabled: boolean; healthy: boolean; period: string }
type Account = { schema: 1; used: number }
type Reservation = { schema: 1; owner: string; bytes: number; period: string }
const safeInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0
const safeId = (v: string) => /^[A-Za-z0-9_-]{1,40}$/.test(v)
function object(x: unknown): Record<string, unknown> {
  if (typeof x !== "object" || x === null || Array.isArray(x)) throw new BackendError(503, "Quota record invalid")
  return x as Record<string, unknown>
}
function globalState(s: Snapshot | null): Global {
  if (!s) throw new BackendError(503, "Quota ledger not initialized")
  const x = object(s.state)
  if (x.schema !== 1 || !safeInt(x.used) || !safeInt(x.attempts) ||
      typeof x.enabled !== "boolean" || typeof x.healthy !== "boolean" || typeof x.period !== "string")
    throw new BackendError(503, "Quota global state invalid")
  return { schema: 1, used: x.used, attempts: x.attempts, enabled: x.enabled, healthy: x.healthy, period: x.period }
}
function accountState(s: Snapshot | null): Account {
  if (!s) return { schema: 1, used: 0 }
  const x = object(s.state)
  if (x.schema !== 1 || !safeInt(x.used)) throw new BackendError(503, "Quota account state invalid")
  return { schema: 1, used: x.used }
}
function reservationState(s: Snapshot): Reservation {
  const x = object(s.state)
  if (x.schema !== 1 || typeof x.owner !== "string" || !safeInt(x.bytes) || x.bytes === 0 || typeof x.period !== "string")
    throw new BackendError(503, "Quota reservation invalid")
  return { schema: 1, owner: x.owner, bytes: x.bytes, period: x.period }
}

// Optimistic concurrency: all three changed records have version/existence
// preconditions. Firestore commits them atomically or changes none of them.
// This is a reservation primitive, not permission to contact R2.
export class PersistentReservationLedger {
  constructor(private readonly store: LedgerStore, private readonly scope: string, private readonly limits: Limits, private readonly period: string) {
    if (!safeId(scope) || !period || !Object.values(limits).every(n => safeInt(n) && n > 0)) throw new Error("Invalid ledger configuration")
  }
  private globalId() { return this.scope + "-global" }
  private accountId(owner: string) { return this.scope + "-account-" + owner }
  private reservationId(id: string) { return this.scope + "-reservation-" + id }

  async initialize(enabled = true, healthy = true) {
    // Diagnostic initialization only. A repeat never resets existing state.
    const id = this.globalId()
    if (await this.store.get(id)) return
    await this.store.commit([{ id, version: null, state: { schema: 1, used: 0, attempts: 0, enabled, healthy, period: this.period } }])
  }

  async reserve(owner: string, id: string, bytes: number): Promise<{ outcome: string; conflicts: number }> {
    if (!safeId(owner) || !safeId(id) || !safeInt(bytes) || bytes === 0 || bytes > this.limits.fileBytes)
      return { outcome: "invalid-input", conflicts: 0 }
    const gid = this.globalId(), aid = this.accountId(owner), rid = this.reservationId(id)
    for (let conflicts = 0; conflicts < 5; conflicts++) {
      const [gs, as, rs] = await Promise.all([this.store.get(gid), this.store.get(aid), this.store.get(rid)])
      const g = globalState(gs), a = accountState(as)
      const result = (outcome: string) => ({ outcome, conflicts })
      if (rs) {
        const prior = reservationState(rs)
        return result(prior.owner === owner && prior.bytes === bytes && prior.period === this.period ? "duplicate" : "id-conflict")
      }
      if (!g.healthy || g.period !== this.period) return result("meter-unverified")
      if (!g.enabled) return result("disabled")
      if (bytes > this.limits.accountBytes - a.used) return result("account-quota")
      if (bytes > this.limits.globalBytes - g.used) return result("global-quota")
      if (g.attempts >= this.limits.classA) return result("operation-budget")
      const ok = await this.store.commit([
        { id: gid, version: gs!.version, state: { ...g, used: g.used + bytes, attempts: g.attempts + 1 } },
        { id: aid, version: as?.version ?? null, state: { ...a, used: a.used + bytes } },
        { id: rid, version: null, state: { schema: 1, owner, bytes, period: this.period } },
      ])
      if (ok) return result("reserved")
      // Re-read every record after conflict. No blind retries of ambiguous
      // network failures: callers may retry the same ID, not invent a new one.
    }
    throw new BackendError(503, "Quota contention; retry same reservation ID")
  }

  async inspect(owners: string[], ids: string[]) {
    const [g, ...rest] = await Promise.all([this.store.get(this.globalId()),
      ...owners.map(o => this.store.get(this.accountId(o))), ...ids.map(id => this.store.get(this.reservationId(id)))])
    return { global: globalState(g), accounts: rest.slice(0, owners.length).map(accountState),
      reservations: rest.slice(owners.length).map(r => r ? reservationState(r) : null) }
  }
}
