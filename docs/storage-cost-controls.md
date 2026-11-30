# Storage cost-control implementation: simulation checkpoint

The testing R2 bucket is private and empty, per the user's dashboard evidence. No R2 credentials are required for this commit. Do not connect student uploads until durable quota enforcement and verification are complete.

## Proposed allocations (decimal units)
- Standard storage: testing 1 GB; production 7 GB; 2 GB account headroom.
- Class A: testing 100,000; production 700,000; 200,000 headroom.
- Class B: testing 1,000,000; production 7,000,000; 2,000,000 headroom.
- Per-file 50 MB; per-account 100 MB; proposed per-account rate 30 admitted operations/minute.
- These are application targets, not provider billing caps; all other account usage must also fit.

## Scope
The in-memory reference policy exercises admission checks, reservations, confirmed transitions, rate/operation ceilings, stale-meter handling and shutdown flags. All tests are offline. The competing Promise admissions execute synchronously in one JS instance; this does not prove concurrency safety across Vercel functions.

## Required before granting R2 access
1. Server-owned Firestore transaction ledger; deny direct client access. Atomically reserve account/global bytes and billable attempts, with durable idempotency, ownership, retries and reconciliation. Use trusted server time and verify actual billing-period boundaries; do not silently reset counters. Keep reserved capacity until object absence and absence of in-flight writers are confirmed.
2. Enforce request-level metering at a trusted data-plane gate. Presigned URLs can be replayed until expiry; counting URL issuance alone is insufficient. Do not expose reusable credentials or URLs that bypass hard operation ceilings. Evaluate bounded streaming via a gateway and provider request/body-size limits before enabling 50 MB files.
3. Include all R2 operations (HEAD, GET, PUT, LIST, multipart, reconciliation, retries, and other account usage as appropriate) in the conservative budget. Verify actual classifications against R2 pricing. Use exact upload size verification, bounded retries and fail closed on unavailable accounting.
4. Store admin shutdown flags in the server-owned ledger; authenticate administrator roles separately. Stop new admissions immediately and account for in-flight operations. Keep cleanup available subject to safe verification.
5. Reconcile provider metrics/object inventory with ledger, test distributed transaction conflicts and failure recovery, configure alerts, and only then connect bucket-scoped credentials to Preview. Never treat a successful simulation as a guarantee of zero charges.

Official references:
- https://developers.cloudflare.com/r2/pricing/
- https://developers.cloudflare.com/r2/api/s3/presigned-urls/
- https://developers.cloudflare.com/billing/understand/usage-based-billing/

## Persistent reservation prototype

Preview-only `storageQuotaDiagnostics/{uid}/runs/{UTC-day}/records` uses tiny fixed fixtures, separate global/account/reservation records and atomic conditional Firestore commits. Two separate HTTP requests compete for each ceiling. Replay uses the same reservation ID; totals persist and are checked via a later request. Existing security rules deny the diagnostic namespace to students; the UI checks that denial. Each testing student gets a bounded set of records per UTC day; repeated clicks still consume Firestore reads and backend calls. Do not expose this diagnostic in production. No live R2 access or production quotas are enabled. The reservation primitive does not implement finalization, provider reconciliation, monthly rollover, Class B accounting, durable rate limiting or administrative controls yet. Those remain required before live use.

## Persistent operation meter prototype

The server-only operation meter atomically updates a shared Class A/B counter, per-account minute counter and unique attempt receipt. A duplicate receipt is never a new provider authorization. A monotonic shutdown transition shares the same version precondition as admissions; requests admitted before shutdown must still be accounted for. The daily, authenticated diagnostic uses fixed tiny limits and fixture clocks. The test switch acts only on its synthetic records. Real administrator authentication, verified billing periods, global reconciliation, shared live ledger and a data-plane gate remain required. In particular, combine upload byte reservations and operation admission in one atomic transition before any live PUT. No R2 credentials or calls are involved.

## Combined gate prototype

One conditional atomic commit now checks and records byte reservations, global Class A/B budgets, per-account rate limits, file ownership and unique attempt receipts. The global record also serializes shutdown and file lifecycle transitions. Provider confirmations are synthetic and server-driven only. Failed or uncertain removal retains reserved bytes; duplicate attempts never grant new provider access. The new eleven checks use bounded daily fixtures and real Firestore commits, not live R2. Before enabling R2, create an isolated shared live ledger (not the per-student diagnostic namespace), verify provider meter freshness and billing windows, implement metered provider operations including cleanup, use trusted clocks, and test a bounded private gateway. Never expose the confirmation or shutdown methods directly to student requests.

## One-time private R2 connection probe

Disabled by default. The designated test UID is configured using STUDI_R2_PROBE_UID and the explicit enable flag STUDI_R2_PROBE_ENABLED=true, only for the adviser branch Preview. R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY are server-only Preview secrets. Restrict the R2 token to Object Read & Write for studi-testing-files only. Never commit or share secrets. The probe has a dedicated server-owned permanent shared namespace storageR2Probe/v1/records and a fixed object __studi_diagnostics/connection-v1.txt. Its maximum admitted usage is one 29-byte PUT and one GET, independently of date or deployment. No retries or redirects; a conditional PUT protects an existing object from overwrite. A timeout or failure retains the reservation. After verified readback the gate stops both operation types. The tiny object is deliberately retained for dashboard verification, then may be cleaned up by the bucket administrator. Do not reset or delete the ledger to retry; investigate first. This bounded probe is NOT a full production ledger or a billing-period meter. Before enabling any general upload, reconcile account-wide usage, implement server-owned live policy and administrator controls, and test a larger-file data plane. Vercel's default payload limit remains 4.5 MB; do not promise 50 MB uploads through it.

### Preview configuration checkpoint

After configuring the three bucket-scoped credentials, the designated test UID and explicit enable flag, a new adviser-branch Preview deployment is required. Keep only branch-specific environment entries. Verify probe access without contacting R2 before invoking the one-time test. No credential values are recorded here. Do not run the probe again after a failed or uncertain attempt; inspect the shared ledger and bucket first.

## Read-only account usage monitor

The administrator-only Preview endpoint queries Cloudflare GraphQL Analytics across all account buckets (no bucket filter), using a separate `CLOUDFLARE_R2_ANALYTICS_TOKEN` secret with Account Analytics: Read, restricted to the relevant account. Existing S3 credentials remain bucket-scoped. A user-triggered report covers rolling 30-day requests and sums 24-hour per-bucket maxima for payload and metadata. Unclassified operation types count against both proposed ceilings. This is a conservative estimate of returned data, not an exact invoice, billing-period counter, freshness guarantee, or upper bound on actual usage. Empty storage, truncated groups, API errors and invalid records fail closed. No automatic polling or S3 requests; reports do not authorize any student operations. Still required: verify reporting against dashboard and billing window, reconcile persistent shared live ledger with provider lag and external usage, add authenticated live controls and a bounded data plane. Sources: https://developers.cloudflare.com/r2/platform/metrics-analytics/ ; https://developers.cloudflare.com/analytics/graphql-api/getting-started/authentication/api-token-auth/ ; https://developers.cloudflare.com/r2/pricing/ .

## Standalone capstone admin dashboard

The usage endpoint now requires only the server-side STUDI_ADMIN_CODE (8–256 characters; longer random codes are preferable for public deployments), not a Firebase student session. Use a random unique code, stored as a branch-specific Vercel Secret; public source must not contain it. The browser keeps it in memory only until lock/reload, and checks it on every report request. Preview/adviser/testing only, protected by existing Vercel deployment protection. No accounts, extra roles, or new dependencies. Charts display actual returned usage by category, bucket, and action. Report failures never show fake zero usage. Manual shutdown UI and actual costs are deferred until live storage enforcement and verified billing data exist.

## Bounded regular-file pilot

Preview adviser branch only, opt-in via NEXT_PUBLIC_STUDI_R2_FILES_ENABLED=true (nonsecret Config, branch-specific). New PDF/TXT/DOCX files use server-side metered R2 requests; legacy Firebase files remain readable. Pilot intentionally limited to 3 MB per file (Vercel standard payload cap), 20 MB per account, 100 MB total, 500 lifetime Class A attempts including conservative deletes, 2,000 lifetime Class B attempts, 15 per minute. Permanent shared server-owned ledger, seven-day expiry on first reservation, no automatic resets. Upload/read attempts check returned Cloudflare analytics as an extra stop signal; provider delay remains possible. No browser presigned URLs. Server-owned ledger determines true metadata and ownership; library listing cannot grant R2 access. Failed/uncertain operations retain quota; no automatic provider retries. Revoke bucket token for immediate emergency shutdown (including historical deployments); flag false requires redeploy. Text PDFs only, first 50 pages/10k characters; scanned PDFs need OCR later. Validate PDF worker runtime, upload/preview/quiz/delete before widening pilot. No production changes or migration yet.

### Pilot activation checkpoint

After saving the branch-specific upload activation flag, deploy a fresh Preview. Verify a text-based PDF upload, file preview, quiz generation, and legacy file access before testing deletion on a disposable file. Do not migrate existing files yet. The production branch remains unchanged.
