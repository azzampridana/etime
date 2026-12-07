# TO-3 — ADMIN balance management

Source implementation and static review only; compilation and runtime remain unverified.
The operator reports 16 applied migrations, latest
`20261204233247_time_off_foundation`, an empty schema diff, and completed Prisma
Client generation. Generated Time Off models/enums were inspected statically.
No database/Prisma commands were executed for TO-3. Applied migration name
normalization is preserved. Backup/recovery readiness remains unconfirmed.

## Routes and boundaries

- ADMIN navigation: Time Off → Employee Balances. No future-phase placeholders.
- Pages: `/admin/time-off/balances`, `/admin/time-off/balances/[employeeId]`.
- GET `/api/admin/time-off/balances`: search, status, eligibility, page, pageSize.
- GET `/api/admin/time-off/balances/[employeeId]`: optional history `page`.
- POST `/api/admin/time-off/balances/[employeeId]/preview`: `{ kind, days, reason,
  originalId? }`. Kind GRANT/DEDUCTION, or REVERSAL with originalId only.
- POST `/api/admin/time-off/balances/[employeeId]/adjustments`: same payload plus
  `expectedState` from preview. Response contains authoritative engine result.

Pages use requirePageUser(true); API boundary and service independently require
active ADMIN. Writes recheck the actor transactionally. Shared mutation-origin
protection (canonical origin, exact comparison, Sec-Fetch-Site) is reused.
Strict Zod input rejects actor IDs, period/balance overrides and unknown keys.
Responses are private/no-store. No sensitive Employee profile, bank, credentials
or raw persistence errors are returned or logged. HTTP 400 validation/domain,
401 session, 403 permission/origin, 404 absent employee, 409 conflict, 500 uncertain
outcome. No automatic mutation retries. Unknown/409 outcomes require explicit reload.

## Read model and population limits

Use calculateTimeOffBalance unchanged. Capture one Jakarta business date per
operation. Consistent read transactions use RepeatableRead. DERIVED mode creates
no rows; current stored periods use their frozen SNAPSHOT. Validate latest anchor
history to prevent silent re-derivation after a changed joinDate or a future period.
Overlaps, unsupported snapshots and malformed ledgers are explicit issues; never
fallback to invented zero balances. Negative raw balances remain visible, blocking writes.
Inactive employees retain historical accrued balance; it is labelled not usable.

Search uses the existing Employee LOCATE pattern (parameterized SQL, physical
lowercase `employee`) to avoid the known adapter LIKE collation issue. Stable sort
is fullName, id. ACTIVE defaults; INACTIVE includes all non-ACTIVE statuses.
Eligibility and employment status are distinct. No department field exists.

Accurately calculate the whole matching population **before** eligibility filtering
and pagination. Bound at 2,000 employees, batches of 100; each batch permits up to
200 current periods and 5,000 requests / 5,000 adjustments. Read limit+1 and fail
explicitly if exceeded; never report truncated balances or page-only summaries.
The read transaction has a 20-second limit; excessive volume requires a separately
designed scalable aggregate read model. Current-period data only, no all-history
ledger scans. No per-employee repository calls in list batches. Nested latest-period
projection is bounded at one per employee; Prisma execution plans remain unverified.

Summary scope is the complete search/status/eligibility-filtered population:
total records, active eligible without integrity issues, active waiting period only,
and usable available days for active healthy records. Missing/future joinDate and
inactive employees are not counted as waiting. 15/30/50 rows; URL filters preserved;
Apply resets page to 1. Page clamped after filtering. Detail history newest createdAt,
id first, 15 per page; complete bounded ledger needed for reversal integrity.

## Adjustment and reversal rules

Active employment, valid joinDate, elapsed waiting period and active current period
without integrity issues are required. GRANT uses positive days, DEDUCTION negative;
whole quantities 1–12, trimmed reason 1–2,000 characters. Grant headroom is
`12 - regularAccruedDays - netGrantDays`. Older grants capped by later accrual
remain valid. Project all mutations by appending an in-memory proposed entry to the
same engine; reject negative raw results. No duplicated UI balance calculation.

Reversal is a separate history interaction, not a generic dropdown option. Full or
partial quantities reference a current-period original GRANT/DEDUCTION, opposite
sign, same employee and period. Engine checks missing originals, chains,
self-reference, duplicate IDs, signs and cumulative limits. Original stays immutable.
Reversing a deduction restores entitlement; reversing a grant can be blocked by
existing reservations. No edits/deletes, mutable balances or administrative repairs
of inactive/waiting/expired/corrupt history in TO-3.

## Transaction/lock contract — mandatory for TO-4 and TO-5

1. Derive actor from session; parse input, never trust client identity/balance.
2. Start interactive transaction with explicit ReadCommitted (20 seconds).
3. Lock actor User row using existing parameterized `SELECT ... FOR UPDATE`.
   If multiple Users must be locked in future, lock distinct IDs in sorted order.
   Re-read active ADMIN. User locks always precede Employee locks.
4. Lock physical Employee row using `SELECT id FROM employee WHERE id = ... FOR UPDATE`.
5. After acquiring locks capture business date, reload Employee, current period,
   all current requests and complete ledger. Do not establish a stale RepeatableRead
   snapshot before waiting. Future request/approval/cancellation writers MUST follow
   this same contract; unrelated writers must not acquire User after Employee.
6. Recalculate current state and compare SHA-256 preview fingerprint of engine inputs
   plus Employee.version. Date, snapshots, commitments and ledger changes reject stale
   preview. This is optimistic concurrency, not an authentication token.
7. Validate projected result, then lazily insert frozen period only if necessary.
   Existing unique employeeId/periodStart is a final duplicate guard.
8. Insert immutable adjustment and AuditLog in the same transaction; commit together.

Invalid first mutations leave no period. Concurrent consumption/reversal serializes
on Employee; stale preview rejects the loser. P2002/P2034/P2003 map to conflict,
other unknown infrastructure errors are sanitized and never retried automatically.
No claim of runtime deadlock/performance verification. A late connection failure
can have an uncertain outcome; inspect history before resubmission.

Audit actions: TIME_OFF_BALANCE_GRANTED, TIME_OFF_BALANCE_DEDUCTED,
TIME_OFF_ADJUSTMENT_REVERSED. Actor/entity identify User and adjustment; metadata
includes Employee, period, signed days, type, original reference, reason, before/after
raw balances and effective entitlements, and evaluation date. No unrelated PII.

## Employee/User integrity

Ordinary joinDate writes were found only in updateEmployee (other paths create
Employees). It now uses the same User→Employee lock order and explicit ReadCommitted.
Counts of persisted periods/requests/adjustments lock the normalized date against
changes/clearing. Unchanged date and other fields are allowed. DERIVED reads do not
lock the date. Detail DTO exposes only joinDateLocked; editor shows readonly hint.
The generic transaction helper accepts optional isolation; all other callers keep
their previous default. Future joinDate writers must reuse this guard/lock contract.

User deletion checks Time Off submitted/reviewed/cancelled requests, created
adjustments and generated documents in addition to existing dependencies. FK
conflict on concurrent history creation becomes a safe application error recommending
deactivation. No automatic deactivation or history deletion. Employee has no existing
hard-delete endpoint; none added. Schema RESTRICT remains final integrity protection.

## UI and static scenario review

Existing Card, Button, DataTable, Pagination, Input, Textarea, Radix Dialog,
ConfirmDialog and NotificationProvider reused. Desktop table/mobile compact cards,
theme tokens, labelled fields, focus management, pending controls and explicit
confirmation. History shows gross/reversed/remaining values and original references.
Success returns authoritative balance and refreshes server data; that form remains
blocked until explicit reload. Preview never persists. Network/500 ambiguity and
conflict preserve input and prevent retry without reload; validation can be corrected.

Source reasoning (not executed tests):

- Missing/future/waiting joinDate: engine reason and usable zero; no adjustment.
- Fourth month four days; January31 clamping; February29 and annual reset: existing
  engine unchanged, schedule returned directly, no elapsed-hour substitutes/carryover.
- Grant within headroom accepted; beyond rejected; later capped grants retained.
- Deductions consume available after approved and pending; negative projection rejected.
- Full/partial/multiple reversals: cumulative engine validation; chains/wrong owner,
  period/sign and excessive reversal rejected. Fully reversed originals remain visible.
- Invalid snapshot/ledger: issue response, controls disabled, no invented balance.
- Read/list/preview: no persistence; first valid adjustment atomically creates period,
  adjustment and audit; any exception rolls all back.
- Concurrent adjustments/reversals/first period vs joinDate: shared lock and fresh reads;
  preview fingerprint/unique FK constraints are additional guards.
- USER/demoted/inactive actor: independent boundary/service auth and transactional recheck.
- JoinDate history guard, unrelated edits allowed, actor references prevent User deletion.
- Existing Attendance/Overtime/Payroll/Reports have no changed calculations or workflows.

## Manual verification pending

1. ADMIN/USER, inactive/demoted ADMIN, direct API, origin rejection and CSRF checks.
2. List filters/search/page sizes, clear/refresh/page clamp; summaries across pages.
3. Null/future/waiting/eligible/inactive employees; month-end/leap/year rollover.
4. Grant headroom, deduction to zero/negative, partial/full repeated reversals, invalid
   original/owner/period, committed entries preserved and complete audit.
5. Two ADMINs preview then commit, double clicks, concurrent reversal and joinDate edit.
6. Confirm read/preview creates no period; failure/audit failure rolls back all writes.
7. Simulate stale/409, network loss, unknown server outcome: no false success or retry.
8. JoinDate protected after history but unrelated fields editable; User deletion blocked
   for each actor relationship; other existing deletion restrictions preserved.
9. Mobile/desktop, light/dark, keyboard, dialog focus/Escape, loading/empty/error states.
10. Inspect real API response shape, Prisma adapter isolation/lock behavior and performance
    under authorized manual verification. Restore/backup readiness requires operator action.

TO-4 may build on this contract after manual acceptance. Requests, review/cancel,
USER UI, historical-period browsing, documents/PDF, attendance and payroll integration
remain deferred. No automatic progression or deployment.
