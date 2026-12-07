# TO-4 — USER Time Off

Source implementation/static review only; no compilation or runtime verification.
TO-3 manual acceptance and migration/generation completion are operator-supplied context.

## Routes and access

Account dropdown → Time Off; bottom navigation unchanged. USER pages `/time-off`,
`/time-off/requests/new`, `/time-off/requests/[requestId]`.
GET `/api/time-off`, POST `/api/time-off/requests`, GET
`/api/time-off/requests/[requestId]`, POST `.../[requestId]/cancel`.
Active USER only, independently checked in API/service; mutation rechecks role/activity
under actor lock. Employee resolves exclusively via authenticated User.userId relation.
Owned request lookup includes employeeId; foreign/unavailable requests return 404.
No Employee link produces an informational dashboard. Inactive employment permits
history and Pending cancellation, not creation. DTOs omit internal actor/audit/adjustment
notes and private Employee profile fields. API private/no-store and existing origin guard.

## Creation and reservations

Strict body `{ days, dates: YYYY-MM-DD[], reason }`; no employee/actor/period overrides.
1–12 whole days, quantity equals unique valid date count; reason trimmed 1–2000 chars.
All dates >= authoritative Jakarta today and inside current anniversary period.
Dates sorted before persistence. Check conflicts against ALL employee PENDING/APPROVED
request dates, independent of history pagination; rejected/cancelled dates reusable.
No weekends/holidays automatically excluded. Engine validates current eligibility and
balance with proposed Pending record; no future-accrual borrowing or separate balance field.
Reference format `TO-YYYY-<full uppercase UUID>` (44 characters), generated server-side;
unique constraint protects collisions, no count/max numbering or automatic retry.

## Shared transaction contract

Existing TO-3 ReadCommitted transaction: actor User FOR UPDATE → role/activity reread →
locate linked Employee → Employee FOR UPDATE → ownership reread → capture clock/date →
period/complete ledger reads → engine projection and overlap validation → lazy period,
request with nested dates and AuditLog → atomic commit. All balance-validity reads follow
Employee lock. Concurrent requests/adjustments serialize through this same lock.
Shared calculation/load and lazy-period helpers extracted to services/time-off-context.ts;
TO-3 authorization, headroom, preview fingerprint, transactions and outputs preserved.
Reads and forms never persist periods. Failed writes/audit roll back all records.

## History and cancellation

All-period history, 15 rows/page, submittedAt DESC + id DESC, status filter and safe page clamp.
Detail includes dates, reasons, submission/review/cancellation timestamps; no document UI.
Cancel body `{ version, reason }`. Same locks; owned authoritative PENDING/version required;
conditional update increments version, records cancelledBy/At/reason and audit atomically.
Preserve original dates/record. Allow past-date/expired-period cancellation and inactive
employment. No current eligibility requirement, no credits to a different period.
Original-period engine before/after raw impact is audited when trustworthy; domain-level
ledger errors omit impact rather than block release, with infrastructure failures aborting.
Approved/rejected/cancelled requests cannot be cancelled through USER flow.

## UI and failure handling

Existing Card/Button/Input/Textarea, confirmation dialog, notifications and theme tokens.
Quantity drives individual date inputs, preserving retained selections. Advisory remaining
balance and explicit confirmation; no optimistic reservation. Conflict/network/unknown
outcome blocks retry until reload/history inspection. No automatic retries. Post-commit
navigation/refresh failures do not report the mutation as failed. English UI, mobile-first.

## Static review and manual verification

The 16 requested reference scenarios were reviewed against source, not executed:
two non-consecutive dates reserve two days; invalid eligibility/date/balance rejected;
future accrual unavailable; common locks serialize ADMIN/USER; lazy period and audit atomic;
owner-only detail/cancel; historical cancellation affects original period only;
Approved cancellation rejected; TO-3 guards and behavior retained.

Manually check these scenarios, two-tab races, stale cancellation versions, network loss,
role demotion/account inactivity, missing Employee link, inactive Employee cancellation,
status filter/page refresh, mobile/desktop and keyboard/dialog focus. Existing bounded
ledger limits (5,000) and adapter isolation behavior remain runtime considerations.
No schema/migration/engine/dependency changes; no database operations or validation commands.
TO-5 approvals/on-behalf/admin cancellation, TO-6 PDFs, holidays, email, Attendance/Payroll
integration and new leave types remain deferred.
