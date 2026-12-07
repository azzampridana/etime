# TO-1 — Time Off foundation

Status: TO-1 foundation, TO-2/TO-2.1 engine and TO-3 ADMIN balances implemented in source.
The user reports migration `20261204233247_time_off_foundation` applied (16 total),
empty schema diff and regenerated Prisma Client. No database operations were performed
for TO-3; runtime verification and backup readiness remain pending. See
time-off-admin-balances.md for the current API/UI, locking and protection contracts.
No Time Off request workflow or PDF generator is implemented.

## Existing architecture and scope

Prisma uses the `mysql` connector and `prisma-client` generator into
`generated/prisma`. Actual server/version compatibility remains unverified.
New tables follow explicit lowercase mappings, CHAR(36) UUIDs, native DATE,
DATETIME(3), ENUM, and JSON conventions. Employee.joinDate is the nullable start
date; do not introduce another start field. Employee.userId is nullable and unique,
with existing User deletion SET NULL behavior. Employment status is independent
from User.isActive. TO-3 adds history guards to Employee joinDate updates and User deletion.

Existing AuditLog and createAuditRecord(data, tx) support transactional auditing.
Reuse them, not a separate TimeOffAuditLog. Payroll demonstrates historical identity
snapshots and private, on-demand PDF rendering; its renderer and contracts remain
unchanged. Time Off documents store data snapshots, never PDF binaries/public URLs.

## Schema responsibilities

- TimeOffPeriod: employee anniversary boundaries and frozen start date, eligibility
  date and policy inputs. Unique employeeId/periodStart prevents duplicate periods.
  Boundaries are inclusive; periodEnd is the day before the next anniversary.
- TimeOffRequest: employee owner separate from submitting User; period, unique
  requestNumber, whole-day total, reason, status/version, submission, review and
  separate cancellation metadata. Employee/status/time and period/status indexes
  support history and balance reads; status/time supports ADMIN queues.
- TimeOffRequestDate: individually selected dates, unique requestId/leaveDate and
  date index. No global date uniqueness; rejected/cancelled requests may be resubmitted.
- TimeOffAdjustment: append-only GRANT/DEDUCTION/REVERSAL with signed whole days,
  reason and actor. Optional reversalOfId references an original via the named
  TimeOffAdjustmentReversals self-relation (RESTRICT delete/update). A nonunique
  reversalOfId index allows multiple partial reversals. No default adjustmentType.
  Employee/period and period/time indexes remain; no speculative type index.
- TimeOffDocument: request/type/version unique, template version, JSON snapshot,
  generator and generation time. `types/time-off.ts` defines snapshot version 1.
  FINAL requires approval identity/time; DRAFT has no approval. Future runtime
  validation must enforce this contract and consistency with document.type.

All new foreign keys use RESTRICT for deletion and identifier updates, including
actors. Actor indexes support FK lookups. Each record has a UUID primary key.
No cascade erases requests, dates, periods, adjustments or documents. RESTRICT does
not itself prevent direct deletion of child records or updates to snapshots: future
services must expose no destructive history/edit operations. No balance is persisted.

Service invariants not expressible by these basic constraints: period ownership
must match request/adjustment employeeId; period boundaries cannot overlap; policy
inputs must be valid; totalDays must equal distinct dates; adjustments nonzero;
reasons nonempty; snapshots immutable; conditional status transitions. Prisma JSON
and TypeScript interfaces alone do not enforce snapshot shape in the database.

## Policy and calendar semantics

`lib/time-off/policy.ts` is the single current policy definition, version 1.0:
annual leave, one day on joinDate, one each monthly anniversary, maximum 12 regular
accrual days per employment year. Eligibility begins once at joinDate plus three
calendar months (month four, four accrued days), not once per annual period.
Null joinDate must produce explicit ineligibility, never a fabricated date.

TO-2 anchors each monthly/yearly anniversary to the original joinDate and clamps
to that target month's final day. Do not add months iteratively to an already-clamped
date. January 31 -> February end -> March 31; February 29 -> February end in non-leap
years. Subsequent eligibility snapshots retain the original waiting-period endpoint.
Historical periods use their snapshots and versioned policy semantics, not current
Employee.joinDate or a future replacement policy. No cron/monthly accrual rows.

DATE values are calendar dates, represented at UTC midnight when passed to Prisma,
consistent with Employee date handling. Business today uses existing getBusinessDate
with Asia/Jakarta; do not use server-local getDate/getMonth or UTC ISO date slicing
to determine today. Event/approval/audit timestamps use server absolute UTC instants.

Requests select individual whole dates: today/future only, no duplicates, one period,
reason required, active eligible employee. No future accrual borrowing. Holidays are
selected/managed manually; no automatic holiday or weekend exclusion is introduced.

Net grant = gross grant - reversed grant; net deduction = gross deduction - reversed deduction.
Effective entitlement = min(12, accrued + net grant).
Raw available = effective entitlement - net deduction magnitude - approved - pending.
Reversals reduce the original category, so deduction reversal is not blocked by the cap.
Pending reserves once; approval moves reserved to approved without double debit.
Reject/cancel releases within the owning period; expiry never carries balance forward.

## Future authorization and transactions (not implemented)

Reuse database-backed active-role guards and the shared mutation-origin protection.
USER ownership is Employee.userId == server session User.id, never supplied identity.
ADMIN can submit on behalf of Employee without a login account; actor and owner stay
separate. Every submission starts PENDING, including ADMIN submissions.

Allowed transitions: PENDING -> APPROVED/REJECTED/CANCELLED; APPROVED -> CANCELLED.
REJECTED/CANCELLED terminal. Approval is whole-request; rejection requires a reason.
Pending cancellation: owner or ADMIN; approved cancellation: ADMIN only. Cancellation
must retain original reviewer/time, not overwrite approval metadata. No arbitrary
client status, actor, timestamps, balances or document snapshots.

Before enabling writers, standardize lock ordering with existing flows: sorted User
IDs (actor and linked employee account when needed), Employee row, then period and
request rows in deterministic order. Recheck actors, ownership and eligibility inside
the transaction. Every operation affecting balance or active overlap—including
adjustment, cancellation and approval—must serialize on the same Employee row.
Employee locking also serializes creation when a period/request does not yet exist.

After locks, read authoritative current state and check PENDING/APPROVED dates across
requests; a transaction alone does not prevent overlap. Existing inTransaction uses
the database's default isolation. Avoid stale repeatable-read snapshots established
before waiting for locks: future repositories must use current/locking reads or an
explicitly reviewed transaction isolation strategy. Recheck balances after waiting.
Normal Attendance lock order must remain compatible; do not add Time Off locking to it.

Insert request and date rows with audit atomically. Decisions use conditional
status/version updates and increment version; zero updated rows is conflict. Unique
period/requestNumber constraints are final duplicate guards, not balance protection.
Handle known uniqueness/deadlock/conflict failures safely; no automatic replay after
an unknown commit outcome. Document version allocation must lock the request and use
the unique request/type/version key; snapshot creation and audit are atomic.

Audit request creation/approval/rejection/cancellation, balance adjustment, document
generation and administrative correction using existing AuditLog entity identifiers,
actor, action and safe metadata. Do not log raw personal profiles or request payloads.
Future detail/document endpoints must enforce ownership/ADMIN, private/no-store and
safe errors independently. Do not expose NIK/bank/contact fields through Time Off DTOs.

Documents are immutable snapshots, including names/positions of employee and approver.
A final letter is valid only while its related request remains APPROVED. Cancellation
preserves its bytes-equivalent snapshot but future downloads/rendering must identify
revoked validity from current request state. Do not silently regenerate historical
identity from current User/Employee. PDF generation/access belongs to TO-6.

## Existing integration work required before enabling workflows

`services/employee.service.ts` update currently permits joinDate changes. Before Time
Off writers are enabled, design protection inside its existing locked transaction:
do not silently rewrite historical periods or allow new overlapping anniversary
periods after a start-date edit. This phase deliberately does not change that flow.

`repositories/user.repository.ts` findUserDeletionDependencies and
`services/user.service.ts` deleteUser do not yet inspect new Time Off actor references.
New RESTRICT foreign keys preserve history, but future integration must return a
clear history/deactivation response instead of a generic FK failure. Employee ownership
survives account removal via existing SET NULL; account deletion is distinct from
employee-history deletion. No Employee hard-delete workflow is added.

## Final policies recorded in TO-2

Effective entitlement including positive grants is capped at 12. Requests use only
the active period; future-period requests wait for rollover. A PENDING request with
any past date cannot be approved normally; an APPROVED request with any past date
cannot be cancelled normally. Today is not past. Cancellation reasons are mandatory.
Normal joinDate edits are prohibited after Time Off history; administrative correction
is a separate workflow. Historical cancellations/adjustments never credit a new period.
Pure engine flags negative raw balances and validates typed reversals. Mutation
safeguards, ordinary adjustment workflows and Employee/User protections are implemented
in TO-3; request approval/cancellation workflows remain deferred.

## Historical TO-1/TO-2 deployment plan (superseded by operator TO-DB report)

At the original TO-1/TO-2 stage no migration SQL had been created or executed. The plan was to prepare and review an additive migration
separately: inspect target engine, casing, parent UUID type/collation, ENUM/JSON/DATE
support, FK/index names and partial artifacts; back up and verify recovery before
approved deployment. No backfill or fake periods/requests are needed. Existing records
remain untouched. Generate Prisma Client separately after schema/migration review.

The current build script runs db:generate, prisma migrate deploy, then next build
--webpack. Do not use build as a harmless validation step: deployment sequencing must
be explicit. Schema-only source is not a deployed database feature. Review the migration
and generated client before enabling any runtime consumers. Never drop Time Off history
as an automatic rollback; coordinate application rollback and manual recovery.

TO-2 provides pure anniversary/clamping/accrual/eligibility/balance calculations and
policy-version interpretation. TO-3 now adds repository reads and adjustment persistence.
Separately authorize validation and manual cases listed in
time-off-engine.md. Pure calculations do not replace the locking strategy above.

## Historical TO-2.1 static migration readiness (not current deployment status)

Repository inspection found 15 existing migration.sql files (User/Attendance/Overtime,
Corrections, Payroll and Employee), latest 20261106000000_employee_profile_contacts.
No Time Off migration or Time Off SQL references were found. Database state was not
queried; absence in repository does not prove absence of manually created tables/data.

The pending foundation contains five mapped tables (time_off_period, time_off_request,
time_off_request_date, time_off_adjustment, time_off_document), four enums (leave type,
request status, document type, adjustment type), and reciprocal User/Employee relations.
All UUID/FK fields remain CHAR(36); dates DATE, timestamps DATETIME(3). Existing
unique constraints (employee/periodStart, requestNumber, request/date, document/type/version)
remain. All new FKs restrict history deletion and identifier updates. The reversal
self-FK needs the table created first; add FKs after referenced tables exist. Relation
arrays do not add physical columns to existing User/Employee tables.

Expected additive migration for an untouched database, not a guarantee. Review actual
MySQL/MariaDB version, table casing, InnoDB, matching parent key type/collation,
ENUM/JSON support, constraint name lengths/collisions, indexes and partial artifacts.
No SQL or backfill was created. If unexpected persisted adjustments exist, STOP for
intent-aware classification; never infer reversal intent from sign or add a blanket
GRANT/DEDUCTION default. Self-FK alone does not enforce sign, same employee/period,
no chains, cumulative limit or immutability; services must enforce these with locks.

Sequence for a separately approved task: inspect target/history/drift -> review full
additive SQL -> verified backup/recovery and writer-safety gate -> approved migration
-> metadata/data verification -> Prisma Client generation -> separately authorized
application verification. MySQL DDL may partially commit; stop on failure, never blindly
retry/drop/rewrite history. No automatic recovery or production operation is authorized.
TO-3 User deletion prechecks now cover Time Off actors; existing Employee records are not
backfilled/modified. Future Employee deletion must preserve history. Build still runs
generation and migration deployment before compilation, so do not use it as preflight.
