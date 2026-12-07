# Time Off V1.0

## Status and scope

TO-1 through TO-8 are implemented in source. TO-8 is a focused static refinement,
not production acceptance. The operator reports satisfactory earlier manual checks;
TO-7 and this refinement still require manual verification. No compilation,
application execution, database queries, PDF rendering or concurrency testing was
performed in TO-8. Backup/recovery and deployment readiness are not established here.

This module manages Annual Leave, reservations, approval, immutable adjustments,
leave letters, monitoring and recorded anniversary-period history. It does not
verify actual attendance or calculate payroll. Before production use, the existing
business policy must be reviewed against applicable employment regulations and
company policy. This document is not a legal compliance determination.

## Reference documentation

- [Foundation](time-off-foundation.md): storage, relations and migration context.
- [Engine and reversal integrity](time-off-engine.md): pure calculations and examples.
- [ADMIN balances](time-off-admin-balances.md): adjustments, limits and lock contract.
- [USER requests](time-off-user-requests.md): ownership, reservation and cancellation.
- [ADMIN requests](time-off-admin-requests.md): on-behalf submission and review.
- [Leave documents](time-off-documents.md): snapshot, recovery and PDF contracts.
- [Overview and history](time-off-overview-history.md): metrics and historical semantics.

Earlier phase documents retain their original implementation-time status/deferred
notes. This master document describes the combined V1.0 scope; it does not replace
their detailed contracts or imply that their manual checklists were executed.

## Policy and calendar examples

- Annual Leave only, whole individual dates; non-consecutive dates are allowed.
- One day accrues on joinDate and each monthly anniversary, using the original
  anchor and month-end clamping. Maximum entitlement is 12 days per anniversary
  period, without carry forward.
- Eligibility begins after three calendar months (four accrued days at that point).
- Example: join 15 January 2026; accrue 1 on 15 January, 2 on 15 February,
  3 on 15 March, 4 on 15 April when eligible. That period ends 14 January 2027.
- Example: join 31 January 2026; subsequent events are 28 February, 31 March,
  30 April (eligibility and four accrued days), then 31 May. The original day
  remains the anchor; February clamping does not permanently move it.
- New requests need current eligibility and healthy available balance. No future
  accrual, past dates, cross-period requests or overlapping active dates.
- Request, rejection and cancellation reasons are mandatory. Dates use Jakarta
  calendar semantics; event timestamps are server-generated absolute instants.
- No weekend/holiday exclusions are inferred. ADMIN acknowledges manual review.

## Navigation and lifecycle

ADMIN: Time Off > Overview, Requests, Employee Balances, History, under
`/admin/time-off`. Request create/detail, employee balance detail, employee history
and persisted period detail retain their existing routes.
USER: account menu > Time Off (`/time-off`), with request creation at
`/time-off/requests/new` and detail at `/time-off/requests/[requestId]`.
Personal history is on My Time Off; bottom navigation is unchanged.

Submission (USER or ADMIN on behalf) creates PENDING and immediately reserves days.
ADMIN approval converts the reservation to consumption, without a second deduction.
PENDING can become APPROVED, REJECTED or CANCELLED. USER cancellation is limited to
owned PENDING requests. ADMIN may cancel APPROVED only while every requested date
is today or later. Approval cannot include past dates. No partial decisions or
reopening terminal REJECTED/CANCELLED requests. Releases affect the original period,
including historical Pending cancellations; they never credit today's period.

## Balance, authorization and transaction architecture

The unchanged `calculateTimeOffBalance` engine owns calculation. DERIVED reads do
not persist periods. First valid mutation lazily freezes a period; SNAPSHOT uses
the stored policy and anchor with complete request/adjustment ledgers.
GRANT, DEDUCTION and controlled partial/full REVERSAL are immutable records.
Engine checks signs, original references, scope, cumulative reversal limits,
annual cap and negative projected balances. Existing previews/fingerprints remain.

API and service independently enforce active ADMIN or active USER, with database
role/activity checks. USER ownership resolves through Employee.userId, never
client-provided actor identity. Request, period and document associations are
verified. Employee employment status is separate from account activity.
JSON mutations retain exact-origin/Sec-Fetch-Site protection; private/no-store
responses and sanitized errors remain. No raw database details are displayed.

Writes retain ReadCommitted: lock User actor, recheck authorization, lock Employee,
reload authoritative state, validate, conditionally update version/status, and
commit mutation/document snapshot/AuditLog atomically. No new locking architecture.
Ordinary joinDate edits coordinate on User then Employee and reject changing an
anchor with persisted Time Off history. User deletion checks Time Off actor
references; FK restrictions remain final protection. Reads use RepeatableRead.
These are source-observed contracts, not verified runtime isolation guarantees.

Forms keep confirmation, pending guards, authoritative refresh and safe conflict
handling. No optimistic balance updates or automatic retry after ambiguous outcomes.
Inspect request/history after network failure or unknown server outcome.

## Documents

Request creation includes immutable DRAFT; approval includes immutable FINAL in
the same transaction. Versioned snapshots retain identity and approval evidence.
PDFKit renders Indonesian leave letters on demand using bundled Noto Sans and
the existing logo. Payslip rendering is separate and unchanged.
Active ADMIN or owning active USER is checked before access and after rendering.
UUID-based filenames, private/no-store and no public PDF storage are preserved.

GET never creates or repairs snapshots. Explicit ADMIN recovery is version-checked,
audited, refuses replacement, and labels current-profile reconstructed identity.
Cancelled FINAL recovery needs matching persisted approval evidence. Unsupported
snapshots/templates fail safely. Rejected/Cancelled documents have invalidity
indicators; current overlays do not rewrite immutable snapshots. Previously
downloaded files cannot be remotely invalidated, and status can change after response.

## Reporting and history

Overview counts eligible active employees independently of zero balance, all
Pending requests, current APPROVED reviewed this WIB month, and distinct employees
with an approved individual date today. Monthly statistics use approved leave
dates; distribution uses submission year/current status. Both are calendar-year
views, not anniversary entitlement or attendance verification.
Upcoming is tomorrow through +14 days. Expiring uses current positive balances in
periods ending today through +30, not a prediction of future expired entitlement.

History uses persisted periods and the currently recorded ledger evaluated today,
not reconstructed historical as-of balances. Missing periods are Not Recorded;
pre-adoption usage is not assumed complete. Expired periods have zero usable
balance; unresolved Pending makes final expiration Undetermined. Integrity or
processing failures are Unavailable, never fabricated zeros. Reporting reads
create no periods, documents, adjustments, decisions or AuditLog records.

## Limits and known limitations

- Calculation population: 2,000 employees, batches of 100; 200 current periods per
  batch, 5,000 requests and 5,000 adjustments per ledger read. Limits are explicit.
- Transactions retain a 20-second limit; large datasets/query plans need manual
  performance verification. No new indexes, caching or jobs were added.
- History pages: 15 rows. Balance list: 15/30/50. Employee selector: 30 matches.
  Overview widgets: 20 results with total/coverage indicators. Period detail shows
  the latest five document metadata references per request with the total count.
- No approved historical cancellation/correction outside the current workflow.
- Browser PDF support, font packaging, long text, page breaks, viewport behavior,
  stale/multi-tab interactions and real database contention remain unverified.
- Global breadcrumbs retain the existing generic Detail label on nested routes,
  including the ADMIN new-request route; the page itself has its specific title.
  No global shared component was changed for this cosmetic limitation.

## TO-8 concrete refinements

- Replaced malformed control-character separators on ADMIN request create/detail.
- Balance detail now labels an integrity-affected available balance Unavailable
  while retaining raw recorded figures for diagnosis. When no calculation exists,
  adjustment pagination no longer incorrectly implies zero recorded entries.
- Stabilized eligibility badge width and allowed narrow-screen labels/actions and
  long identity text to wrap where necessary.
- Clarified existing required request/adjustment fields without changing validation.

All business services, schemas, engine, transaction architecture, PDF renderer,
Prisma/migrations/generated Client and unrelated modules are unchanged by TO-8.

## Final manual acceptance checklist (not executed)

1. Active ADMIN/USER access, inactive/demoted actors, cross-user requests/documents,
   wrong employee-period pair, direct endpoints and cross-site mutation rejection.
2. Missing Employee link, null/future joinDate, waiting period, eligibility at three
   months, zero balance, inactive employment and integrity/unsupported snapshots.
3. Original monthly anchor, month-end/leap-year clamping, anniversary reset and WIB
   midnight boundaries; no future accrual or carry forward.
4. Individual separated dates reserve their exact quantity; reject duplicates,
   overlaps, past/cross-period dates and insufficient balance. ADMIN on-behalf too.
5. Approve fully reserved zero-available requests without double deduction; reject
   past-date approval and partial/terminal decisions. Require all relevant reasons.
6. USER Pending cancellation and ADMIN release/Approved-cancellation boundaries;
   historical release never credits current entitlement.
7. Grant/deduct headroom, full/partial/multiple reversals, stale previews, wrong
   original/period and immutable originals; concurrent requests/adjustments.
8. Two-tab versions, duplicate clicks, role changes during waits, joinDate race,
   User deletion protection, audit failure rollback and unknown-outcome reload.
9. DRAFT/FINAL atomicity, frozen identities, missing/unsupported document handling,
   recovery provenance, invalidity overlays, ownership and private PDF responses.
10. PDF Unicode, logo/fonts, long content, twelve dates, multi-page output and
     unchanged Payslip behavior; downloaded-file invalidation limitation understood.
11. TO-7 metric definitions, year/date windows, distinct employees, non-consecutive
     dates, expiring/Pending warnings, complete-ledger limits and no read-side writes.
12. History filters/pagination, persisted versus Not Recorded, historical snapshot
     authority, expired zero usable versus Undetermined/Unavailable, document links.
13. Mobile/tablet/desktop, light/dark, long names/reasons, keyboard/dialog focus,
     loading/empty/error states, form preservation, confirmation and refresh feedback.

Deferred: Attendance/Payroll integration, more leave types, half days, multi-level
approval, holiday calendars, email, exports, historical correction/backfill, public
verification and cryptographic signatures. Each needs separate authorization.

Planned source refinement is complete. Final acceptance remains with the operator;
this document does not assert production readiness or exhaustive security testing.
