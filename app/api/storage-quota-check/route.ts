import { NextResponse } from "next/server"
import { BackendError, studentBackend } from "@/lib/server-firestore"
import { PersistentReservationLedger } from "@/lib/storage/persistent-reservations"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } })
const configs = {
  global: { globalBytes: 50, accountBytes: 50, fileBytes: 50, classA: 2 },
  account: { globalBytes: 100, accountBytes: 50, fileBytes: 50, classA: 2 },
  operations: { globalBytes: 100, accountBytes: 100, fileBytes: 50, classA: 1 },
  disabled: { globalBytes: 100, accountBytes: 100, fileBytes: 50, classA: 2 },
  unhealthy: { globalBytes: 100, accountBytes: 100, fileBytes: 50, classA: 2 },
}
type Scenario = keyof typeof configs
const scenarioNames = Object.keys(configs) as Scenario[]
const owners = (s: Scenario) => s === "account" ? ["student-a", "student-a"] : ["student-a", "student-b"]
const ids = ["slot-a", "slot-b"]

export async function POST(request: Request) {
  try {
    const backend = await studentBackend(request)
    const body = await request.json()
    // One bounded set of fixture documents per verified student per UTC day.
    // No caller-controlled quota, account ID, document path, or timestamp.
    const day = new Date().toISOString().slice(0, 10)
    const store = backend.quotaDiagnosticStore(day)
    const make = (s: Scenario) => new PersistentReservationLedger(store, s, configs[s], day)
    if (body?.action === "initialize") {
      for (const s of scenarioNames) await make(s).initialize(s !== "disabled", s !== "unhealthy")
      return reply({ ok: true, day })
    }
    if (body?.action === "attempt") {
      const s = body.scenario as Scenario
      const slot = body.slot
      if (!scenarioNames.includes(s) || (slot !== 0 && slot !== 1)) return reply({ error: "Invalid test slot" }, 400)
      return reply(await make(s).reserve(owners(s)[slot], ids[slot], 50))
    }
    if (body?.action === "report") {
      const results = []
      for (const s of scenarioNames) {
        const uniqueOwners = [...new Set(owners(s))]
        const snapshot = await make(s).inspect(uniqueOwners, ids)
        const expected = s === "disabled" || s === "unhealthy" ? 0 : 1
        const actual = snapshot.reservations.filter(r => r !== null).length
        const accountSum = snapshot.accounts.reduce((sum, a) => sum + a.used, 0)
        const ownership = snapshot.reservations.every((r, i) => !r || r.owner === owners(s)[i] && r.bytes === 50 && r.period === day)
        results.push({ scenario: s, pass: actual === expected && snapshot.global.used === expected * 50 &&
          snapshot.global.attempts === expected && accountSum === expected * 50 && ownership,
          reservations: actual, bytes: snapshot.global.used, attempts: snapshot.global.attempts })
      }
      return reply({ day, results })
    }
    return reply({ error: "Invalid diagnostic action" }, 400)
  } catch (error) {
    if (error instanceof BackendError) return reply({ error: error.message }, error.status)
    return reply({ error: "Quota diagnostic failed" }, 502)
  }
}
