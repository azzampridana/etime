# TO-2 / TO-2.1 — Pure Time Off engine and typed reversals

Source implementation only. All reference scenarios below were reviewed by reading
source, not by executing code. No automated tests or test files were created.
No Prisma/DB commands, app startup, compilation or runtime verification occurred.

## Architecture and API

No authentication, Prisma, browser APIs, network, clock reads, side effects or input
mutation. `calculateTimeOffBalance(input: TimeOffEngineInput): TimeOffEngineResult`
in lib/time-off/engine.ts is the public composition entry point. Supporting pure
modules are calendar.ts, period.ts (eligibility/period/accrual), balance.ts and
validation.ts (existing ApplicationError convention). Contracts are in types/time-off.ts.

Inputs are discriminated:

- DERIVED: employeeId, joinDate (nullable), evaluationDate, isEmployeeActive, mode.
  Use only when no persisted period/transactions exist. Applies current policy and
  zero transactions; it is not a fallback for missing history or failed queries.
- SNAPSHOT: same common fields plus periodSnapshot, requests[], adjustments[].
  Uses snapshot.startDateSnapshot, eligibilityDate, period bounds and versioned policy.
  Live joinDate is intentionally ignored, even if null or different. Each input record
  includes id, periodId and status/totalDays. Adjustments additionally require employeeId,
  adjustmentType (GRANT/DEDUCTION/REVERSAL), signed adjustmentDays and reversalOfId
  (null on originals, required on reversals). Complete data
  must be supplied; do not feed a paginated subset into a balance computation.

No arbitrary aggregate inputs enter the unified engine. Low-level calculateLeaveBalance
accepts explicit totals for callers that already guarantee period scoping/deduplication.
aggregateTimeOffTransactions enforces period ID equality and unique IDs within each
entity type, valid statuses, positive whole request quantities and nonzero signed
adjustments. Period ownership is checked against employeeId in snapshot mode.
Authentication/selected-date ownership/conflicts are future service responsibilities.

Output groups avoid duplicated sources of truth:

- authoritative joinDate, evaluationDate, policyVersion;
- eligibility (date, flag, reason), period (number/bounds/next start), periodStatus;
- accrual (days, cap, accrued months, remaining, last/next date, fully-accrued, schedule);
- balance (gross/reversed/net grants and deductions, effectiveGrantDays, entitlement, approved commitment,
  pending reservation, raw/usable available, integrityIssues);
- expiration (last day, next start, signed calendar-day difference, expired flag,
  unreserved remaining, potential/final expired days, unresolved pending);
- canRequest and requestBlockReasons.

canRequest is preliminary: active employee, eligible, ACTIVE period, positive available
and no blocking integrity issue. Inactive employees retain calculated balance information
but cannot request. Authorization and transaction rechecks are not replaced by this flag.

Conceptual call (not executed):

```ts
const result = calculateTimeOffBalance({
  mode: "DERIVED", employeeId, joinDate: "2026-01-31",
  evaluationDate: "2026-04-30", isEmployeeActive: true,
});
// result.accrual.accruedDays = 4; nextAccrualDate = 2026-05-31
```

TO-3 can map an authorized employee/period and complete scoped transaction reads to
SNAPSHOT input for ADMIN balance views. TO-4 must recalculate inside its existing
locking design before accepting selected dates/amount, then persist and audit atomically.
Neither integration is implemented here.

## Exported helpers

Calendar:

- calendarDate(string): CalendarDate — strict canonical validation.
- calendarDateFromDatabase(Date | string): CalendarDate — DATE only, UTC midnight.
- businessDateFromInstant(Date): CalendarDate — explicit instant, existing Jakarta helper.
- compareCalendarDates(CalendarDate, CalendarDate): number.
- addCalendarDays(CalendarDate, signedInteger): CalendarDate (negative subtracts).
- calendarDaysBetween(from, to): number.
- isLeapYear(year): boolean; daysInMonth(year, month): number.
- monthlyAnniversary(originalAnchor, monthOffset): CalendarDate.
- annualAnniversary(originalAnchor, yearOffset): CalendarDate.

Period/accrual:

- currentPolicySnapshot(): TimeOffPolicySnapshot.
- validatePolicySnapshot(TimeOffPolicySnapshot): void.
- calculateEligibility(joinDate | null, evaluationDate, waitingPeriodMonths): EligibilityResult.
- resolveLeavePeriod(joinDate, evaluationDate): LeavePeriod | null.
- validatePeriodSnapshot(snapshot, employeeId): LeavePeriod.
- getPeriodStatus(period, evaluationDate): LeavePeriodStatus.
- calculateRegularAccrual(joinDate, period, evaluationDate, policy): AccrualResult.

Balance:

- aggregateTimeOffAdjustments(employeeId, periodId, readonly adjustments[]): TimeOffAdjustmentTotals.
- aggregateTimeOffTransactions(employeeId, periodId, readonly requests[], readonly adjustments[]): TimeOffBalanceTotals.
- calculateLeaveBalance(totals & { regularAccruedDays, annualEntitlementDays,
  isEligible, isCurrentPeriod }): TimeOffBalanceResult.

## Calendar and anniversary semantics

CalendarDate is a canonical string YYYY-MM-DD, validated at public boundaries, supported
years 1000–9999 (MySQL DATE range). Invalid dates, silent rollover, invalid Date objects,
non-integer offsets and out-of-range operations fail explicitly. Near year 9999,
operations needing the next anniversary beyond the range fail instead of truncating.

Database DATE conversion preserves UTC date components and rejects non-midnight Date
objects. It never converts a DATE to Jakarta. Event conversion uses getBusinessDate with
the caller's explicit instant; its implicit current-time default is never invoked.
No global date utility was modified. UTC ordinal subtraction is used only for differences
between date-only values, never for month counts or local/DST elapsed timestamps.

Anniversaries always derive from original joinDate plus an offset. January 31 clamps
in February then restores March 31. February 29 clamps to February 28 in non-leap years
and returns to February 29 in leap years. The new period's clamped start does not become
the monthly anchor: February 28, 2025 still leads to March 29 for a February 29 joiner.

Eligibility is original joinDate + three calendar months, once per employment. Missing
joinDate, future employment and waiting period are ordinary result reasons, not corrupt
data. Period number starts at 1; start/end inclusive; next anniversary is exclusive.
Before joinDate there is no derived active period. On anniversary a new period starts
with one day and no carry-forward. Period resolution is constant time, not a loop across
years. Accrual enumerates only 12 anchored events within the selected period. Each
schedule row's accruedDays is the cumulative scheduled entitlement at that event;
isAccrued indicates whether the explicit evaluation date has reached it. Next accrual
is null after the twelfth event; nextPeriodStart remains independently available.

## Policy version and snapshots

Version 1.0 is finalized here because TO-1 has no migrated/persisted Time Off records.
The schema's numeric snapshot fields must match V1: monthly=1, annual=12, waiting=3.
The V1 interpretation is explicit, independent of later changes to current constants.
Unsupported versions, numeric mismatches, employee mismatch, non-anniversary bounds
and inconsistent eligibilityDate throw ApplicationError; there is no current-policy
fallback. Valid stored bounds/eligibility are retained; periodNumber/next start derive
from their validated original anchor. TO-2.1 adds only adjustment type/reference schema
fields; version1.0 calendar and entitlement policy semantics are unchanged.

Final policy flags capture effective cap12, ACTIVE_ONLY requests (also excludes future
periods), no normal approval with past dates, no approved cancellation with past dates,
joinDate lock after history, and mandatory cancellation reason. Today is not past.
Approval/cancellation and Employee mutation enforcement remain unimplemented.

## Balance and adjustment semantics

Net grant = grossGrantDays - reversedGrantDays.
Net deduction = grossDeductionDays - reversedDeductionDays (positive magnitudes).
Effective entitlement = min(annual entitlement, accrued + netGrantDays).
Raw available = effective entitlement - netDeductionDays - approved - pending.
Usable available = max(0, raw) only when eligible and period ACTIVE; otherwise zero.
Negative raw remains in output with blocking NEGATIVE_RAW_BALANCE, never repaired.
All quantities/sums must be finite safe integers; fractional, NaN, Infinity, negative
aggregate totals, zero adjustments, invalid request totals and overflow are errors.

Positive grants accelerate entitlement up to12; their effective contribution decreases
as regular accrual catches up. They do not erase negative deductions. Approved includes
future committed dates, not proof of actual leave taken. Pending -> approved moves the
same quantity between buckets, with no double deduction. Rejected/cancelled contribute0.

TO-2.1 resolves the previous representation limitation: explicit REVERSAL +1 referencing
DEDUCTION -3 yields net deduction2 and balance10 at full accrual. A generic GRANT +1
still does not reverse the deduction. Original records remain immutable; no inference
from reason text, sign alone, or array ordering is used.

Adjustment aggregation uses three passes: validate/map all records, resolve and sum
reversals per original, then aggregate originals minus reversed amounts. Input arrays
and records are not changed. Reversal-first input is accepted. No recursion is needed:
only GRANT/DEDUCTION targets are allowed, rejecting reversal chains and cycles.
All records must match explicit employeeId/periodId. Duplicate IDs, missing/self
references, invalid types/signs, original references on GRANT/DEDUCTION, missing
references on REVERSAL, over-reversal (including after full reversal), zero/fractional/
unsafe numbers and overflow throw TIME_OFF_* ApplicationError. No automatic repair.

Multiple partial reversals are permitted. Remaining reversible amount for an original
is abs(original.adjustmentDays) minus the sum of its reversal magnitudes. The cumulative
check uses that per-original amount, never a category-wide allowance. Gross/net grants,
gross/net deduction magnitudes and reversed category totals are finite nonnegative
safe integers. No adjustment records disappear when net/effective contribution is0.

Public contract change: positiveAdjustmentDays/negativeAdjustmentDays are replaced by
grossGrantDays, reversedGrantDays, netGrantDays, grossDeductionDays,
reversedDeductionDays, netDeductionDays. effectivePositiveAdjustmentDays becomes
effectiveGrantDays. adjustmentCount includes all records; reversalCount is its reversal
subset. Regular accrued remains at result.accrual.accruedDays (no duplicate field).
The unified entry signature is unchanged. Only Time Off callers reference these fields.
Low-level aggregate callers remain responsible for complete scoped records and reference
validation; calculateLeaveBalance checks numeric aggregates and gross/reversed/net
consistency but cannot infer per-record validity from totals alone.

## Expiration and historical limitations

UPCOMING before start, ACTIVE through end, EXPIRED from next start. daysUntilExpiration
is the signed calendar-day distance to periodEnd: zero on the last day, negative after.
An expired snapshot accrues only its twelve events; usable balance is0 and no balance
moves to the new period. Raw historical values remain visible.

Unreserved remaining = max(0, raw). For expired periods, potentialExpiredDays excludes
pending from deductions (the balance potentially left after release). finalExpiredDays
is null with unresolved pending or integrity issues; otherwise equals unreserved remaining.
For 12 entitlement/7 approved/2 pending: remaining3, potential5, final null. No requests
are automatically cancelled, approved or deleted. A clamped display value never removes
the negative raw/integrity flag from the same result.
Expiration uses net deduction after reversals:12 accrued, original deduction3,
reversed1, approved5, pending0 yields final expired5 and usable0. Old-period records
are never imported into a new-period calculation; mismatched period inputs are rejected.

Historical evaluation changes accrual dates, NOT transaction history. Current-status
rows cannot reconstruct which requests were pending/approved or which adjustments
existed at a past instant. Callers seeking a true as-of result must provide correctly
reconstructed transaction state; the engine has no event history or reconciliation
service and does not claim temporal correctness from current rows. Even expired final
balance describes the supplied transaction set, not an irrevocable accounting close.

## Reference scenarios — static reasoning only, none executed

| Scenarios | Expected source behavior |
| --- | --- |
| 1–2 | Null/future joinDate:0 accrued/available, ineligible, no active period. |
| 3–5 | Jan15 join:1 on join day,3 Apr14,4 and eligible Apr15. Waiting-period usable0. |
| 6–9 | Jan31:4 Apr30, next May31;1 Feb27,2 Feb28;2 Mar30, next Mar31. |
| 10–11 | Dec15:12/no next accrual; Jan15 next year:period2,1 day, no repeat waiting. |
| 12 | Feb29 join:Feb28 2025 period2,1 day, next Mar29. |
| 13–14 | 8−2−1=5; adding deduction3 yields2. |
| 15–17 | 8+2=10;11+3 capped12;12+3−2 yields10 after cap. |
| 18 | Approved2/pending3 and approved5/pending0 both leave3 from entitlement8. |
| 19 | Entitlement4/approved3/pending2:raw−1, usable0, integrity block. |
| 20 | Apr14 17:00 UTC becomes Apr15 Jakarta; Jan15 join accrues4 and eligible. |
| 21 | Snapshot anchor wins over changed live joinDate; invalid snapshot fails. |
| 22–23 | Expired usable0; unresolved pending prevents final expired balance. |
| 24 | Inactive employee retains calculations; canRequest false. |
| 25 | TO-2.1: explicit deduction reversal +1 restores balance10; generic grant does not. |

Also manually review duplicate IDs, cross-period transactions, unsupported version,
invalid dates/quantities, safe-integer overflow, inclusive end dates, multi-year leap
boundaries, cancellation without new-period credit, and rejected/cancelled contribution.
These are review expectations, not runtime/test results.

## Integration prerequisites

Preserve TO-1 locking/isolation design: the pure engine is not concurrency protection.
Employee joinDate runtime lock and User deletion history precheck remain pending.
Inspected Employee service/repository expose no hard-delete flow; any future deletion
must precheck Time Off history and respect RESTRICT, not rely on an opaque FK failure.
No Employee, User, Attendance, Overtime, Payroll, auth, UI or global date code changed.

Migration and Prisma Client generation remain pending. Build deploys migrations and
must not be used casually for validation. Manual verification must be separately
authorized. Owner must review employment-policy compliance before production;
this engine is not a claim of legal compliance. TO-3 readiness is conditional on
database/client readiness, runtime verification and safe mutation service integration.

## TO-2.1 reference scenarios — source reasoning only, none executed

| Scenarios | Expected behavior |
| --- | --- |
| 1–2 | Accrued8 + grant2 ->10; accrued8 - deduction3 ->5. |
| 3–4,23 | Accrued12/deduction3: reversal1 ->10; reversal3 ->12. |
| 5–6 | Accrued8/grant3: reversal-1 ->10; reversal-3 ->8. |
| 7 | Deduction5/reversals2+1: reversed3, net/remaining reversible2. |
| 8–13 | Over-reversal, wrong sign, missing original, reversal chain, employee/period mismatch: error. |
| 14 | Reversal before original yields identical valid totals. |
| 15–16 | Accrued12/grant3 cap12; deduction3/reversal1 leaves10. |
| 17 | Accrued4/grant2/approved5/reversal-2: raw-1, usable0, canRequest false. |
| 18–19 | Entitlement10/net deduction2/approved3/pending2 ->3; approved5/pending0 still3. |
| 20 | Expired accrued12/net deduction2/approved5 ->final5, usable0. |
| 21–22 | Extra reversal after full reversal, fractional quantity: error. |
| 24 | New period without transactions accrues1, no carry-forward. |
| 25 | Jan31 join/Apr30 evaluation remains accrued4/eligible/next May31. |

## TO-3 integration (source implemented; runtime unverified)

See time-off-admin-balances.md for actual routes, bounded reads, transaction isolation,
Employee locks, audit and joinDate/deletion guards. Operator reports migration and
Prisma generation completed manually. Engine source is unchanged by TO-3.

All normal adjustments/reversals require active ADMIN from server session, active period,
valid employee, nonempty reason, and atomic AuditLog. Expired-period administrative
correction is separate. Reuse TO-1 deterministic User -> Employee -> period/request lock
order and current-read/isolation strategy across all Time Off mutations. After obtaining
locks, reread the complete transaction set and remaining reversible amount; calculate
projected balance with this engine. Reject negative raw results (also for grant reversals).
Reject a new GRANT exceeding current capacity12 minus effectiveEntitlementDays; capping
historical grants as accrual advances is not permission to silently accept excess grants.
Do not overwrite/delete originals. Persist adjustment plus audit in one transaction.

For concurrent +2 reversals of deduction-3, the second transaction must reread after
waiting and reject because only1 remains. Pure functions alone cannot prevent this race.
TO-3 now implements the mutation service, authorization boundaries, repository, API and UI.

Implemented UI: Adjust Balance offers Add/GRANT and Deduct/DEDUCTION, employee/current period,
current/projected balances, quantity, mandatory reason and confirmation. History shows
type, original/reversed/remaining amounts, actor/reason/date and original reference.
Reverse is available only for original GRANT/DEDUCTION with remaining capacity in an
eligible period; support partial/full quantity, mandatory reason, projection and
confirmation. All restrictions must be checked again on the server.
