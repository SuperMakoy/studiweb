import { SimulatedQuotaLedger, TESTING_LIMITS, PRODUCTION_LIMITS, type Limits } from "./quota-policy"

export type QuotaCheck = { name: string; pass: boolean; detail: string }
const period = "simulation-period"
const now = 1000
const fixture: Limits = { fileBytes: 50, accountBytes: 100, globalBytes: 150, classA: 20, classB: 20, perMinute: 20 }
const fresh = (overrides: Partial<Limits> = {}, validUntil = 120000) =>
  new SimulatedQuotaLedger({ ...fixture, ...overrides }, period, validUntil)
function expect(condition: boolean, message: string) { if (!condition) throw new Error(message) }

export async function runQuotaChecks(): Promise<QuotaCheck[]> {
  const results: QuotaCheck[] = []
  async function check(name: string, fn: () => void | Promise<void>) {
    try { await fn(); results.push({ name, pass: true, detail: "Expected policy outcome observed" }) }
    catch (e) { results.push({ name, pass: false, detail: e instanceof Error ? e.message : "Unexpected error" }) }
  }
  await check("Real proposed limits leave shared headroom", () => {
    expect(TESTING_LIMITS.globalBytes + PRODUCTION_LIMITS.globalBytes === 8_000_000_000 &&
      TESTING_LIMITS.classA + PRODUCTION_LIMITS.classA === 800_000 &&
      TESTING_LIMITS.classB + PRODUCTION_LIMITS.classB === 8_000_000, "Combined allocation changed")
    expect(TESTING_LIMITS.fileBytes === 50_000_000 && TESTING_LIMITS.accountBytes === 100_000_000 &&
      PRODUCTION_LIMITS.fileBytes === 50_000_000 && PRODUCTION_LIMITS.accountBytes === 100_000_000, "File/account allocation changed")
  })
  await check("Reject invalid sizes and IDs", () => {
    const q = fresh()
    for (const n of [0, -1, 1.5, NaN, Infinity]) expect(!q.reserve("a", "x", n, period, now).ok, "Invalid size allowed")
    expect(!q.reserve("a", "../x", 1, period, now).ok && q.usage().classA === 0, "Invalid request charged or allowed")
  })
  await check("Exact file limit allowed; one byte over denied", () => {
    const q = fresh(TESTING_LIMITS)
    expect(q.reserve("a", "x", 50_000_000, period, now).ok, "Exact file limit rejected")
    expect(q.reserve("a", "y", 50_000_001, period, now).reason === "file-limit", "Oversize allowed")
  })
  await check("Account quota includes unfinished reservations", () => {
    const q = fresh()
    expect(q.reserve("a", "x", 50, period, now).ok && q.reserve("a", "y", 50, period, now).ok, "Exact account capacity rejected")
    expect(q.reserve("a", "z", 1, period, now).reason === "account-quota" && q.usage("a").total === 100, "Account overage")
  })
  await check("Global quota includes all accounts", () => {
    const q = fresh()
    for (const [owner, id] of [["a","x"],["b","y"],["c","z"]]) expect(q.reserve(owner,id,50,period,now).ok, "Capacity rejected")
    expect(q.reserve("d","w",1,period,now).reason === "global-quota" && q.usage().total === 150, "Global overage")
  })
  await check("Competing admissions: one remaining slot", async () => {
    const q = fresh({ globalBytes: 50 })
    const r = await Promise.all(["a","b"].map(owner => Promise.resolve().then(() => q.reserve(owner, owner, 50, period, now))))
    expect(r.filter(x => x.ok).length === 1 && q.usage().total === 50 && q.usage().classA === 1, "Reservation race")
  })
  await check("Competing admissions: same account", async () => {
    const q = fresh({ accountBytes: 50 })
    const r = await Promise.all(["x","y"].map(id => Promise.resolve().then(() => q.reserve("a", id, 50, period, now))))
    expect(r.filter(x => x.ok).length === 1 && q.usage("a").total === 50, "Account race")
  })
  await check("Duplicate reservation cannot consume capacity again", () => {
    const q = fresh()
    expect(q.reserve("a","x",20,period,now).ok && !q.reserve("a","x",20,period,now).ok && q.usage().total === 20 && q.usage().classA === 1, "Duplicate admitted")
  })
  await check("Commit converts reserved bytes without double-counting", () => {
    const q = fresh()
    q.reserve("a","x",20,period,now)
    expect(q.confirmUpload("a","x",20).ok && q.usage().reserved === 0 && q.usage().committed === 20 && q.usage().total === 20, "Incorrect accounting")
    expect(!q.confirmUpload("a","x",20).ok, "Duplicate confirmation allowed")
  })
  await check("Size mismatch freezes admissions and keeps reservation", () => {
    const q = fresh()
    q.reserve("a","x",20,period,now)
    expect(q.confirmUpload("a","x",21).reason === "size-mismatch" && q.usage().reserved === 20, "Reservation lost")
    expect(q.reserve("b","y",1,period,now).reason === "meter-unverified", "Circuit breaker failed")
  })
  await check("Timeout or unverified deletion does not free capacity", () => {
    const q = fresh()
    q.reserve("a","x",50,period,now)
    expect(!q.confirmRemoved("a","x",false).ok && q.usage().reserved === 50, "Released uncertain upload")
  })
  await check("Verified deletion releases capacity; IDs are not reused", () => {
    const q = fresh({ globalBytes: 50 })
    q.reserve("a","x",50,period,now); q.confirmUpload("a","x",50)
    expect(q.confirmRemoved("a","x",true).ok && q.usage().total === 0, "Deletion not accounted")
    expect(!q.reserve("a","x",1,period,now).ok && q.reserve("b","y",50,period,now).ok, "Capacity reuse incorrect")
  })
  await check("Foreign owner cannot read, retry, confirm or remove", () => {
    const q = fresh()
    q.reserve("a","x",10,period,now)
    expect(!q.retry("b","x",period,now).ok && !q.confirmUpload("b","x",10).ok && !q.confirmRemoved("b","x",true).ok, "Foreign reservation access")
    q.confirmUpload("a","x",10)
    expect(!q.read("b","x",period,now).ok && q.usage().classB === 0, "Foreign read allowed")
  })
  await check("Class A budget includes retries and stops at ceiling", () => {
    const q = fresh({ classA: 2 })
    expect(q.reserve("a","x",10,period,now).ok && q.retry("a","x",period,now).ok, "Valid attempt denied")
    expect(q.retry("a","x",period,now).reason === "operation-budget" && q.usage().classA === 2 && q.usage().total === 10, "Retry budget bypass")
  })
  await check("Class B budget stops reads at ceiling", () => {
    const q = fresh({ classB: 2 })
    q.reserve("a","x",10,period,now); q.confirmUpload("a","x",10)
    expect(q.read("a","x",period,now).ok && q.read("a","x",period,now).ok, "Valid read denied")
    expect(q.read("a","x",period,now).reason === "operation-budget" && q.usage().classB === 2, "Read budget bypass")
  })
  await check("Rate limit blocks bursts and renews next minute", () => {
    const q = fresh({ perMinute: 2 })
    q.reserve("a","x",10,period,now); q.confirmUpload("a","x",10)
    expect(q.read("a","x",period,now).ok && q.read("a","x",period,now).reason === "rate-limit", "Burst not blocked")
    expect(q.read("a","x",period,60000).ok, "Next minute blocked")
  })
  await check("Upload shutdown preserves reads and pending reservations", () => {
    const q = fresh()
    q.reserve("a","x",10,period,now); q.confirmUpload("a","x",10)
    q.reserve("a","y",10,period,now); q.setSwitches(false,true)
    expect(q.reserve("b","z",1,period,now).reason === "disabled" && q.retry("a","y",period,now).reason === "disabled", "Upload shutdown bypass")
    expect(q.read("a","x",period,now).ok && q.usage().reserved === 10, "Existing access or reservation lost")
  })
  await check("Full emergency shutdown blocks both operation classes", () => {
    const q = fresh()
    q.reserve("a","x",10,period,now); q.confirmUpload("a","x",10)
    q.setSwitches(false,false)
    expect(q.reserve("a","y",1,period,now).reason === "disabled" && q.read("a","x",period,now).reason === "disabled", "Emergency stop bypass")
  })
  await check("Expired or unhealthy meter fails closed", () => {
    const q = fresh({}, 1000)
    expect(q.reserve("a","x",1,period,1001).reason === "meter-unverified", "Stale usage allowed")
    const q2 = fresh(); q2.markUnhealthy()
    expect(q2.reserve("a","x",1,period,now).reason === "meter-unverified" && q2.usage().classA === 0, "Unhealthy usage allowed")
  })
  await check("Unverified billing period cannot silently reset counters", () => {
    const q = fresh()
    q.reserve("a","x",1,period,now)
    expect(q.reserve("a","y",1,"next-period",now).reason === "period-unverified" && q.usage().classA === 1, "Unverified rollover")
  })
  return results
}
