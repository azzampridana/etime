# TO-5 - ADMIN requests and approval

Source implementation and focused static review only. No compilation, tests,
application startup, database queries, or runtime verification were performed.
TO-4 runtime verification remains a prerequisite for manual acceptance.

## Routes and security

Pages: /admin/time-off/requests, /new, /[requestId].
API base: /api/admin/time-off/requests.
- GET base: search, status (default PENDING), employeeId, from/to submission
  dates in Jakarta, page. Server pagination 15, submittedAt DESC/id DESC.
- POST base: { employeeId, days, dates, reason }, always creates PENDING.
- GET /employees?search=: narrow employee options, maximum 30, no linked-user requirement.
- GET /[requestId]: detail and original-period balance context.
- POST /[requestId]/decision: { action, version, acknowledged: true } for APPROVE;
  { action, version, reason } for REJECT or CANCEL. Strict schemas reject extras.

Pages, API boundaries and services require active ADMIN independently. Mutations
reuse the existing exact-origin/Sec-Fetch-Site and JSON-body protection. All API
responses are private/no-store. No bank/profile secrets or raw persistence errors.
List count covers all matching requests, not just its page; no per-row engine work.
Search follows existing parameterized LOCATE conventions and lowercase tables.

## Decisions and dates

PENDING -> APPROVED, REJECTED, CANCELLED. APPROVED -> CANCELLED only when every
original date is today or later in Asia/Jakarta. REJECTED/CANCELLED are terminal.
No partial decision, date changes, automatic approval or reopening.
Approval requires explicit manual review acknowledgment of dates, holidays and
operations; this does not implement a holiday calendar.

Approval rechecks active employment, eligibility, original active period, complete
unique in-period dates, no past dates, no other active overlap and healthy balance.
It replaces the existing PENDING ledger entry with APPROVED: no second deduction
and no additional availableDays >= totalDays condition. Fully reserved zero
available balance can be approved. Past-date Pending requests remain Pending until
explicit rejection/cancellation. Reasons are trimmed and mandatory for releases.

Pending rejection/cancellation is permitted for past dates, expired periods and
inactive employees. Approved cancellation validates original dates and period and
preserves reviewedById/reviewedAt. Release changes status in the original period;
no adjustment or credit to a new/current period. Unreliable balance impact is
reported unavailable without repairing malformed unrelated ledger records.

## Shared creation and transactions

TO-4 creation moved unchanged into createLockedTimeOffRequest; USER keeps its own
ownership lock boundary, ADMIN supplies an explicitly selected Employee after
locking. Shared numbering TO-YYYY-UUID, validation, lazy period, dates and audit.
ADMIN on-behalf needs no linked User and does not bypass accrual/eligibility.
New audit metadata records submissionMode explicitly. Legacy origin is unknown
when not recorded; current account role is never used to infer historical origin.

ReadCommitted transactions: User actor lock -> active ADMIN recheck -> preliminary
request lookup -> Employee lock -> authoritative request/employee/period reread ->
one Jakarta date captured after waits -> validation/projection -> conditional
status/version update -> AuditLog -> commit. The Employee lock serializes with
TO-3 adjustments and TO-4 creation/cancellation. Zero updated rows return conflict.
Audit contains actor/entity, period, number, statuses/versions, days/dates, reason,
approval acknowledgment and reliable original-period impact. Audit failure rolls
back. No automatic retry of unknown outcomes; UI blocks until explicit reload.

## Presentation and USER integration

Existing Card/Button/Input/Textarea, pagination, request summary, confirmation and
notification components reused. Responsive cards and theme tokens. Approval and
release require confirmation; no optimistic decisions. Successful decisions refresh
server data. USER existing DTO/detail already show statuses/timestamps/reasons and
still allow cancellation only for PENDING. Refresh fetches authoritative balance.
Historical period balances are evaluated today from current ledger statuses, not
represented as reconstructed balances at submission. Current balance has its own link.
Employee search shows up to 30 matches; refine search for additional employees.

## Static review / manual acceptance

The requested 21 scenarios were traced in source, not executed. Manually verify:
1. ADMIN list/detail access; USER/disabled/demoted ADMIN denied; invalid origins denied.
2. Approval preserves available balance, including fully reserved zero available.
3. Past dates block approval; rejection requires reason and releases original reservation.
4. On-behalf employee without User creates PENDING; normal eligibility/date/balance checks.
5. Pending cancellation after dates/period expiry or inactive employment remains allowed.
6. Approved cancellation today/future succeeds, preserves review metadata; any past date blocks.
7. Terminal states cannot reopen; stale versions conflict; two-tab USER/ADMIN races serialize.
8. Concurrent adjustment/request does not overspend; historical release does not credit today.
9. Audit failure leaves no partial state; unknown network outcomes require inspection, not retry.
10. TO-3 and TO-4 flows, filters, pagination, mobile/dark mode, dialogs and refreshed USER balance.

No schema, migration, generated Client, policy or engine changes. Existing working
changes preserved. No PDF/documents, Overview, historical reporting, holidays,
email, Attendance/Payroll integration or TO-6 work.
