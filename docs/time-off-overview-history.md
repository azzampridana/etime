# TO-7: ADMIN Overview and Historical Records

## Routes and authorization

Pages: `/admin/time-off`, `/admin/time-off/history`,
`/admin/time-off/history/[employeeId]`, and
`/admin/time-off/history/[employeeId]/[periodId]`.
GET APIs mirror history routes under `/api/admin/time-off/history`; Overview
uses `/api/admin/time-off/overview`. Existing Requests and Balances routes remain.
Pages use the existing ADMIN page guard and dynamic rendering. Each service
independently requires a database-backed active ADMIN. API boundaries also check
ADMIN and return private/no-store responses. UUIDs, years and pagination are
validated; period detail requires the employee-period ownership pair.

## Metric and calendar definitions

Each service captures one Asia/Jakarta business date. DATE columns retain their
calendar representation; submission/review windows use explicit +07:00 instants.

- Eligible employees: ACTIVE, valid started joinDate, waiting period reached.
  Zero available balance does not remove eligibility. Missing/invalid dates are
  counted separately as unknown, independent of balance integrity warnings.
- Pending: every currently PENDING request, including historical/inactive cases.
- Approved this month: currently APPROVED with reviewedAt in the current WIB
  calendar month, independent of the statistics year selector.
- On leave today: distinct employees with an individual APPROVED leave date today.
- Monthly days: individual dates on currently APPROVED requests in the selected
  calendar year. Future scheduled dates are included, not attendance-verified.
- Distribution: current statuses of requests submitted in the selected WIB year;
  not historical status-at-date reconstruction. Counts cover all matches.
- Upcoming: tomorrow through today +14 inclusive, with only matching dates shown.
- Overdue Pending: any past leave date OR original period ended before today.
  Nothing is automatically rejected/cancelled.

Accessible compact tables are used for statistics. Chart.js is installed, but the
existing attendance/OT charts have module-specific contracts; no additional chart
infrastructure or dependency is needed for these small exact-value tables.

## Expiration and history

Expiring balances use current periods ending today through today +30, active
employees and positive current available days. Complete candidate ledgers and
the existing TO-3 SNAPSHOT/DERIVED path are used. Metadata is batched before
loading ledgers, so unrelated employees' balances are not recalculated.
The amounts are current unused balances, not future expiration forecasts.
Pending reservations remain visible. Coverage warnings and limits are explicit.

History lists persisted periods only, newest first. The current-balance link can
show DERIVED mode; no hypothetical historical periods are generated. Not Recorded
means no period evidence, not 12 unused days. Recorded/expired counts use database
aggregation and do not require a linked USER.

Historical calculations use the stored period/policy/anchor, complete period
request and adjustment ledgers, and the unchanged calculateTimeOffBalance engine.
Live joinDate is not substituted for the historical anchor. These are currently
recorded transactions evaluated today, not an as-of ledger reconstruction.
Persisted periods do not establish complete pre-adoption history.

Expired periods have zero usable balance. Pending reservations leave final
expired days undetermined. Negative balances, ownership errors, unsupported
snapshots, missing reversal originals or limits produce Unavailable, not zero.
Period details show accrual, gross/reversed/net adjustments, request decisions,
and document metadata only. Existing request detail handles document validity
and authorized PDF access; TO-7 never invokes recovery or snapshot generation.

## Read-only and limits

No mutation, AuditLog, period persistence, document recovery, schema or engine
change. Read operations reuse RepeatableRead / 20-second transaction limits.
No database queries were executed during implementation.

- Overview eligibility/expiration population: maximum 2,000 active employees,
  in batches of 100. Above this, these widgets are unavailable, not partial totals;
  database aggregate request metrics remain independent.
- Current-period metadata: existing 200-period limit per batch. Calculation
  ledgers: maximum 5,000 request rows and 5,000 adjustment rows per batch/read.
  Overflow invalidates the affected calculation rather than using truncated rows.
- Scheduled and expiring widgets: first 20, total matching/calculated count shown.
  Up to 20 named coverage warnings, with full warning count; warnings explicitly
  indicate incomplete expiration coverage.
- Employee/period/request/adjustment histories: 15 per page, stable ID tie-breaks,
  page clamped after filtering. Request and adjustment detail pagers are independent.
- Documents: latest five metadata references per displayed request and full count;
  no snapshot JSON loaded. Request detail remains the authorized access point.

Large datasets can still exceed the existing transaction timeout. Query plans,
latency, generated-client typing and rendering require owner verification. No new
indexes, caching or background infrastructure were introduced.

## Manual verification checklist (not executed)

1. Active ADMIN opens Overview/History; USER, inactive and demoted ADMIN cannot.
2. Eligible employee with zero balance remains counted; missing joinDate is unknown.
3. Historical Pending is counted and overdue warnings include expired periods.
4. Monthly approval counts use reviewedAt and exclude later-cancelled requests.
5. Today uses distinct employees and individual approved dates, including gaps.
6. Monthly statistics use leave dates, distribution uses WIB submission dates;
   verify Dec/Jan and midnight boundaries and year selection.
7. Upcoming excludes Pending/Cancelled and unrelated dates; tomorrow..+14 inclusive.
8. Expiring uses anniversary end today..+30, positive balances, Pending and both modes.
9. Open Overview/History and confirm no periods, documents or audits are created.
10. Search/status/record filters, pagination and no-USER/inactive employees work.
11. Change employeeId/periodId pairing: unauthorized period association is rejected.
12. Historical snapshot remains authoritative even if live employee information differs.
13. Expired balance is unusable; unresolved Pending means final expiration undetermined.
14. Unrecorded/pre-adoption gaps do not imply unused entitlement or complete history.
15. Invalid snapshot, negative balance, ledger ownership/reversal problems and limits
    show Unavailable/coverage warnings without misleading zeros.
16. Request and adjustment pagers retain each other's state; documents stay private
    and existing DRAFT/FINAL validity rules still apply through request details.
17. Verify mobile/dark mode, empty/loading/error states, keyboard navigation and
    exact Overview active state without highlighting it on child routes.
18. Regression-check TO-3 adjustment/reversal, TO-4 requests/cancellation,
    TO-5 review and TO-6 PDF independently; their mutation implementations are unchanged.

Source implementation and focused static review only. No compilation, runtime,
database concurrency or performance acceptance is claimed. TO-8 is not started.
