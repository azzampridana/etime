# TO-6 - Leave letter documents

Source implementation and focused static review only. No compilation, PDF rendering,
database access, tests or runtime verification performed. TO-4/5/6 require combined
manual acceptance.

## PDF and assets

Existing PDFKit (package ^0.20.2), Node runtime, local NotoSans Regular/Bold and
assets/images/company-logo-1.png. Existing Next tracing already includes these assets.
Separate leave-letter-v1 renderer; Payslip renderer, snapshots and behavior unchanged.
A4 portrait, white, navy text, restrained gold line, Indonesian terminology, actual
request number, individual date-only dates, Jakarta event timestamps and page numbers.
Measured wrapping, character fallback for long unbroken strings, explicit page breaks.
No invented department, legal entity details, signatures, stamps or certified signature.
Company label uses established Enneaphos Group identity. No PDF binaries persisted.

## Snapshot contract and lifecycle

Runtime Zod schema version 1, template leave-letter-v1, document version 1. Typed
contract replaces the previous unused foundation placeholder. JSON captures company,
employee name/number/position, request/period/policy/dates/reason, actual submitter,
approval when FINAL, generation actor/time and explicit identity provenance. No bank,
contact details, salary or credentials. Unsupported versions fail safely.

Shared request creation persists DRAFT alongside request/dates/lazy period and audit.
Approval persists FINAL alongside conditional status/version mutation and audit. FINAL
reuses valid saved DRAFT submission identity, adding actual reviewer/time. Snapshot
failure rolls back the transaction. No PDF rendering within write transactions.
Existing ReadCommitted User -> Employee locks and balance projection remain unchanged.
Approval still converts the existing reservation rather than deducting it again.
No update/delete operations exist for snapshots; unique request/type/version applies.

## Legacy recovery

GET never creates a snapshot. ADMIN explicitly confirms recovery with reviewed request
version and origin-protected JSON POST. Same locks; authoritative request/documents
reloaded, duplicate type rejected, snapshot and recovery audit commit together.

Recover missing DRAFT first. It preserves original persisted request fields/timestamps,
but available employee/submitter profile labels are observed at recovery time and
prominently identified as reconstructed, not historical submission-time evidence.
Approval of legacy Pending without valid DRAFT fails atomically with recovery guidance.
Missing FINAL for APPROVED requires a valid DRAFT and persisted reviewer/time.
For CANCELLED, FINAL recovery additionally requires a matching approval AuditLog
(actor, request number, employee, period, quantity, earlier approval version). Never
infer approval solely from cancellation. Missing/contradictory evidence refuses recovery.
Recovered FINAL is clearly marked reconstructed and, if Cancelled, invalid. Existing
snapshots cannot be overwritten or silently repaired. Recovery does not change requests,
versions, leave dates, review metadata, adjustments or balances.

## Authorization and routes

GET /api/admin/time-off/requests/[requestId]/documents/pdf
GET /api/time-off/requests/[requestId]/documents/pdf
Query: type=DRAFT|FINAL, version=1, disposition=inline|attachment.
POST /api/admin/time-off/requests/[requestId]/documents/recover
Body: { type: DRAFT|FINAL, version: requestVersion, acknowledged: true }.

Active ADMIN or active USER with current persisted Employee.userId ownership. Every
PDF fetch checks request, type/version and document relationship; cross-owner access
returns 404. Rechecks authorization/ownership/status/version after rendering and refuses
known concurrent changes. Private/no-store, nosniff, UUID-derived safe filenames.
Snapshots stay server-side. Both detail pages show a concise Leave Documents section.
Preview uses authenticated inline response in a new tab; download uses attachment.
No public URLs, filesystem paths, new storage, ordinary-read audit writes or GET mutations.

## Validity and limitations

PENDING: DRAFT prominently not approved. APPROVED: FINAL with recorded electronic
approval, historical DRAFT remains Draft. REJECTED: DRAFT marked invalid; no FINAL.
CANCELLED: all existing documents marked DIBATALKAN - TIDAK BERLAKU on every page,
with authoritative cancellation timestamp/reason, preserving original snapshot/approval.
Current-status overlay is separate from immutable JSON. Downloaded files cannot be
remotely invalidated; status can also change after the final server check/response.
Fonts/logo must remain packaged. Browser PDF viewer availability varies. Long content,
page breaks, image placement, download behavior and concurrency remain runtime-unverified.
Missing profile department is omitted. Historical actor labels without snapshots cannot
be independently reconstructed; recovery explicitly records this limitation.

## Combined manual acceptance

The requested 19 TO-6 scenarios were traced in source, not executed. Manually verify:
- USER and ADMIN on-behalf creation produce PENDING + DRAFT + audit atomically.
- Snapshot/audit failure rolls back creation or approval, including lazy period creation.
- Approval creates FINAL and preserves available balance, including fully reserved zero.
- Snapshot identities stay fixed after employee/account profile changes.
- DRAFT has no approval; FINAL shows actual reviewer and Jakarta timestamp.
- Rejection/Cancelled overlays are obvious on every page and snapshots remain intact.
- Cross-user, inactive account, wrong role, document type/version and origin tampering fail.
- Preview/download creates no documents; missing documents show recovery guidance.
- Legacy recovery is explicit, labelled, version checked, audited and duplicate safe.
- Cancelled FINAL recovery without proven approval is refused; proven recovery is invalid.
- Nonconsecutive dates, midnight boundaries, historical release and TO-3 adjustments work.
- Long names/reasons, Unicode, 12 dates, wrapping, multiple pages and footer numbering.
- Mobile/desktop, light/dark UI, preview/download and unchanged Payslip output.

No schema, migrations, generated Client, engine/formulas, dependencies, Payroll behavior,
TO-3 adjustment/reversal or TO-4/5 eligibility/status rules changed. Only required atomic
document integration and explicit legacy recovery precondition were added. No TO-7/8.
