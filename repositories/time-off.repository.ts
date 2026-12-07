import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/db/prisma";
import type { DatabaseTransaction } from "@/lib/db/transaction";
import type { TimeOffListInput } from "@/schemas/time-off-admin.schema";

const employeeSelect = { id: true, userId: true, fullName: true, employeeNumber: true, jobTitle: true, joinDate: true,
  employmentStatus: true, version: true, timeOffPeriods: { orderBy: [{ periodStart: "desc" }, { id: "desc" }], take: 1 } } satisfies Prisma.EmployeeSelect;
export type TimeOffEmployeeRecord = Prisma.EmployeeGetPayload<{ select: typeof employeeSelect }>;
export function timeOffTransaction<T>(operation: (tx: DatabaseTransaction) => Promise<T>) {
  return getPrisma().$transaction(operation, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 20000 });
}
export function timeOffRead<T>(operation: (tx: DatabaseTransaction) => Promise<T>) {
  return getPrisma().$transaction(operation, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 20000 });
}
export function findTimeOffEmployee(id: string, tx: DatabaseTransaction) {
  return tx.employee.findUnique({ where: { id }, select: employeeSelect });
}
export async function findTimeOffPopulation(input: TimeOffListInput, tx: DatabaseTransaction) {
  // Existing Employee search uses LOCATE to avoid the MariaDB adapter LIKE collation issue.
  const status = input.status === "ALL" ? Prisma.empty : input.status === "ACTIVE"
    ? Prisma.sql`AND employmentStatus = 'ACTIVE'` : Prisma.sql`AND employmentStatus <> 'ACTIVE'`;
  const ids = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT id FROM employee
    WHERE (LOCATE(${input.search}, fullName) > 0 OR LOCATE(${input.search}, COALESCE(employeeNumber, '')) > 0)
    ${status} ORDER BY fullName, id LIMIT 2001`);
  return ids;
}
export function findTimeOffEmployees(ids: string[], tx: DatabaseTransaction) {
  return tx.employee.findMany({ where: { id: { in: ids } }, select: employeeSelect });
}
export function findCurrentTimeOffPeriods(ids: string[], date: Date, tx: DatabaseTransaction) {
  return tx.timeOffPeriod.findMany({ where: { employeeId: { in: ids }, periodStart: { lte: date }, periodEnd: { gte: date } },
    orderBy: [{ employeeId: "asc" }, { periodStart: "asc" }], take: 201 });
}
export function findTimeOffLedger(periodIds: string[], tx: DatabaseTransaction) {
  return Promise.all([
    tx.timeOffRequest.findMany({ where: { periodId: { in: periodIds } }, select: { id: true, employeeId: true, periodId: true, status: true, totalDays: true }, take: 5001, orderBy: { id: "asc" } }),
    tx.timeOffAdjustment.findMany({ where: { periodId: { in: periodIds } }, include: { createdBy: { select: { name: true } } },
      take: 5001, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
  ]);
}
export type TimeOffLedger = Awaited<ReturnType<typeof findTimeOffLedger>>;

// TO-7 monitoring reads: database aggregates never depend on a paginated widget.
export async function readTimeOffOverviewCounts(date: Date, monthStart: Date, monthEnd: Date, yearStart: Date, yearEnd: Date, tx: DatabaseTransaction) {
  const [pending, approvedThisMonth, onLeave, overduePending, distribution] = await Promise.all([
    tx.timeOffRequest.count({ where: { status: "PENDING" } }),
    tx.timeOffRequest.count({ where: { status: "APPROVED", reviewedAt: { gte: monthStart, lt: monthEnd } } }),
    tx.$queryRaw<{ total: bigint }[]>(Prisma.sql`SELECT COUNT(DISTINCT r.employeeId) AS total
      FROM time_off_request r JOIN time_off_request_date d ON d.requestId = r.id
      WHERE r.status = 'APPROVED' AND d.leaveDate = ${date}`),
    tx.timeOffRequest.count({ where: { status: "PENDING", OR: [
      { dates: { some: { leaveDate: { lt: date } } } }, { period: { periodEnd: { lt: date } } },
    ] } }),
    tx.timeOffRequest.groupBy({ by: ["status"], where: { submittedAt: { gte: yearStart, lt: yearEnd } }, _count: { _all: true } }),
  ]);
  return { pending, approvedThisMonth, onLeaveToday: Number(onLeave[0].total), overduePending,
    distribution: distribution.map(row => ({ status: row.status, count: row._count._all })) };
}
export async function readApprovedTimeOffMonths(start: Date, end: Date, tx: DatabaseTransaction) {
  const rows = await tx.$queryRaw<{ month: number; total: bigint }[]>(Prisma.sql`
    SELECT MONTH(d.leaveDate) AS month, COUNT(*) AS total FROM time_off_request_date d
    JOIN time_off_request r ON r.id = d.requestId
    WHERE r.status = 'APPROVED' AND d.leaveDate >= ${start} AND d.leaveDate < ${end}
    GROUP BY MONTH(d.leaveDate) ORDER BY month`);
  return rows.map(row => ({ month: Number(row.month), count: Number(row.total) }));
}
export async function readScheduledTimeOff(from: Date, through: Date, tx: DatabaseTransaction) {
  const where: Prisma.TimeOffRequestWhereInput = { status: "APPROVED", dates: { some: { leaveDate: { gte: from, lte: through } } } };
  const total = await tx.timeOffRequest.count({ where });
  const items = await tx.timeOffRequest.findMany({ where, take: 20, orderBy: [{ employee: { fullName: "asc" } }, { id: "asc" }],
    select: { id: true, requestNumber: true, employee: { select: { fullName: true, employeeNumber: true } },
      dates: { where: { leaveDate: { gte: from, lte: through } }, orderBy: [{ leaveDate: "asc" }, { id: "asc" }], select: { leaveDate: true } } } });
  return { total, items };
}
export async function listTimeOffHistoryEmployees(input: import("@/schemas/time-off-report.schema").TimeOffHistoryInput, date: Date, tx: DatabaseTransaction) {
  const clauses = [Prisma.sql`(LOCATE(${input.search}, e.fullName) > 0 OR LOCATE(${input.search}, COALESCE(e.employeeNumber, '')) > 0)`];
  if (input.status !== "ALL") clauses.push(Prisma.sql`e.employmentStatus = ${input.status}`);
  if (input.records !== "ALL") clauses.push(input.records === "RECORDED"
    ? Prisma.sql`EXISTS (SELECT 1 FROM time_off_period p WHERE p.employeeId = e.id)`
    : Prisma.sql`NOT EXISTS (SELECT 1 FROM time_off_period p WHERE p.employeeId = e.id)`);
  const where = Prisma.join(clauses, " AND ");
  const counts = await tx.$queryRaw<{ total: bigint }[]>(Prisma.sql`SELECT COUNT(*) AS total FROM employee e WHERE ${where}`);
  const total = Number(counts[0].total), pageSize = 15, page = Math.min(input.page, Math.max(1, Math.ceil(total / pageSize)));
  const ids = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT e.id FROM employee e WHERE ${where}
    ORDER BY e.fullName, e.id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
  const employeeIds = ids.map(row => row.id);
  const [employees, persisted, expired] = await Promise.all([
    tx.employee.findMany({ where: { id: { in: employeeIds } }, select: { id: true, fullName: true, employeeNumber: true, joinDate: true, employmentStatus: true }, orderBy: [{ fullName: "asc" }, { id: "asc" }] }),
    tx.timeOffPeriod.groupBy({ by: ["employeeId"], where: { employeeId: { in: employeeIds } }, _count: { _all: true } }),
    tx.timeOffPeriod.groupBy({ by: ["employeeId"], where: { employeeId: { in: employeeIds }, periodEnd: { lt: date } }, _count: { _all: true } }),
  ]);
  return { total, page, pageSize, items: employees.map(employee => ({ ...employee,
    persistedCount: persisted.find(p => p.employeeId === employee.id)?._count._all ?? 0,
    expiredCount: expired.find(p => p.employeeId === employee.id)?._count._all ?? 0 })) };
}
export async function listRecordedTimeOffPeriods(employeeId: string, requestedPage: number, tx: DatabaseTransaction) {
  const total = await tx.timeOffPeriod.count({ where: { employeeId } }), pageSize = 15;
  const page = Math.min(requestedPage, Math.max(1, Math.ceil(total / pageSize)));
  const items = await tx.timeOffPeriod.findMany({ where: { employeeId }, orderBy: [{ periodStart: "desc" }, { id: "desc" }], take: pageSize, skip: (page - 1) * pageSize });
  return { items, total, page, pageSize };
}
export async function readTimeOffPeriodHistory(employeeId: string, periodId: string, requestPage: number, adjustmentPage: number, tx: DatabaseTransaction) {
  const where = { employeeId, periodId }, pageSize = 15;
  const [requestTotal, adjustmentTotal] = await Promise.all([tx.timeOffRequest.count({ where }), tx.timeOffAdjustment.count({ where })]);
  requestPage = Math.min(requestPage, Math.max(1, Math.ceil(requestTotal / pageSize)));
  adjustmentPage = Math.min(adjustmentPage, Math.max(1, Math.ceil(adjustmentTotal / pageSize)));
  const [requests, adjustments] = await Promise.all([
    tx.timeOffRequest.findMany({ where, select: { ...adminRequestSelect,
      _count: { select: { documents: true } },
      documents: { select: { id: true, type: true, version: true, generatedAt: true }, orderBy: [{ generatedAt: "desc" }, { id: "desc" }], take: 5 },
    }, orderBy: [{ submittedAt: "desc" }, { id: "desc" }], take: pageSize, skip: (requestPage - 1) * pageSize }),
    tx.timeOffAdjustment.findMany({ where, include: { createdBy: { select: { name: true } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: pageSize, skip: (adjustmentPage - 1) * pageSize }),
  ]);
  return { requests, adjustments, requestTotal, adjustmentTotal, requestPage, adjustmentPage, pageSize };
}
export function createTimeOffPeriod(data: Prisma.TimeOffPeriodUncheckedCreateInput, tx: DatabaseTransaction) {
  return tx.timeOffPeriod.create({ data });
}
export function createTimeOffAdjustment(data: Prisma.TimeOffAdjustmentUncheckedCreateInput, tx: DatabaseTransaction) {
  return tx.timeOffAdjustment.create({ data });
}

export function findLinkedTimeOffEmployee(userId: string, tx: DatabaseTransaction) {
  return tx.employee.findUnique({ where: { userId }, select: employeeSelect });
}
const requestSelect = { id: true, employeeId: true, periodId: true, requestNumber: true, leaveType: true,
  totalDays: true, reason: true, status: true, version: true, submittedAt: true, reviewedAt: true,
  rejectionReason: true, cancelledAt: true, cancellationReason: true,
  dates: { select: { leaveDate: true }, orderBy: [{ leaveDate: "asc" }, { id: "asc" }] },
} satisfies Prisma.TimeOffRequestSelect;
export type UserTimeOffRequest = Prisma.TimeOffRequestGetPayload<{ select: typeof requestSelect }>;
export function findOwnedTimeOffRequest(id: string, employeeId: string, tx: DatabaseTransaction) {
  return tx.timeOffRequest.findFirst({ where: { id, employeeId }, select: requestSelect });
}
export async function listOwnedTimeOffRequests(employeeId: string, page: number, status: "ALL" | "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED", tx: DatabaseTransaction) {
  const where: Prisma.TimeOffRequestWhereInput = { employeeId, ...(status === "ALL" ? {} : { status }) };
  const total = await tx.timeOffRequest.count({ where });
  const currentPage = Math.min(page, Math.max(1, Math.ceil(total / 15)));
  const items = await tx.timeOffRequest.findMany({ where, select: requestSelect, orderBy: [{ submittedAt: "desc" }, { id: "desc" }], take: 15, skip: (currentPage - 1) * 15 });
  return { items, total, page: currentPage, pageSize: 15 };
}
export function findActiveTimeOffDateConflict(employeeId: string, dates: Date[], tx: DatabaseTransaction, excludeId?: string) {
  return tx.timeOffRequestDate.findFirst({ where: { leaveDate: { in: dates }, request: { employeeId, ...(excludeId ? { id: { not: excludeId } } : {}), status: { in: ["PENDING", "APPROVED"] } } }, select: { id: true } });
}
export function createTimeOffRequest(data: Prisma.TimeOffRequestUncheckedCreateInput, tx: DatabaseTransaction) {
  return tx.timeOffRequest.create({ data, select: requestSelect });
}
export function cancelTimeOffRequest(id: string, employeeId: string, version: number, actorId: string, reason: string, at: Date, tx: DatabaseTransaction) {
  return tx.timeOffRequest.updateMany({ where: { id, employeeId, status: "PENDING", version },
    data: { status: "CANCELLED", version: { increment: 1 }, cancelledById: actorId, cancelledAt: at, cancellationReason: reason } });
}
export function findOwnedTimeOffPeriod(id: string, employeeId: string, tx: DatabaseTransaction) {
  return tx.timeOffPeriod.findFirst({ where: { id, employeeId } });
}

const adminRequestSelect = { ...requestSelect,
  employee: { select: { id: true, fullName: true, employeeNumber: true, employmentStatus: true, joinDate: true } },
  period: true,
  submittedBy: { select: { name: true } }, reviewedBy: { select: { name: true } }, cancelledBy: { select: { name: true } },
} satisfies Prisma.TimeOffRequestSelect;
export type AdminTimeOffRequest = Prisma.TimeOffRequestGetPayload<{ select: typeof adminRequestSelect }>;
export function findAdminTimeOffRequest(id: string, tx: DatabaseTransaction) {
  return tx.timeOffRequest.findUnique({ where: { id }, select: adminRequestSelect });
}
export function findTimeOffSubmissionAudit(id: string, tx: DatabaseTransaction) {
  return tx.auditLog.findFirst({ where: { entityType: "TimeOffRequest", entityId: id, action: "TIME_OFF_REQUEST_SUBMITTED" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { metadata: true } });
}
export function decideTimeOffRequest(id: string, employeeId: string, status: "PENDING" | "APPROVED", version: number, data: Prisma.TimeOffRequestUncheckedUpdateManyInput, tx: DatabaseTransaction) {
  return tx.timeOffRequest.updateMany({ where: { id, employeeId, status, version }, data: { ...data, version: { increment: 1 } } });
}
export function findTimeOffEmployeeOptions(search: string, tx: DatabaseTransaction) {
  return tx.$queryRaw<{ id: string; label: string }[]>(Prisma.sql`
    SELECT id, CONCAT(fullName, CASE WHEN employeeNumber IS NULL THEN '' ELSE CONCAT(' - ', employeeNumber) END) AS label
    FROM employee WHERE LOCATE(${search}, fullName) > 0 OR LOCATE(${search}, COALESCE(employeeNumber, '')) > 0
    ORDER BY fullName, id LIMIT 30`);
}
export async function listAdminTimeOffRequests(input: import("@/schemas/time-off-review.schema").TimeOffReviewListInput, tx: DatabaseTransaction) {
  const parts = [Prisma.sql`(LOCATE(${input.search}, r.requestNumber) > 0 OR LOCATE(${input.search}, e.fullName) > 0 OR LOCATE(${input.search}, COALESCE(e.employeeNumber, '')) > 0)`];
  if (input.status !== "ALL") parts.push(Prisma.sql`r.status = ${input.status}`);
  if (input.employeeId) parts.push(Prisma.sql`r.employeeId = ${input.employeeId}`);
  // Submission filters are Jakarta calendar boundaries, independent of server timezone.
  if (input.from) parts.push(Prisma.sql`r.submittedAt >= ${new Date(`${input.from}T00:00:00+07:00`)}`);
  if (input.to) parts.push(Prisma.sql`r.submittedAt <= ${new Date(`${input.to}T23:59:59.999+07:00`)}`);
  const where = Prisma.join(parts, " AND ");
  const counts = await tx.$queryRaw<{ total: bigint }[]>(Prisma.sql`SELECT COUNT(*) AS total FROM time_off_request r JOIN employee e ON e.id = r.employeeId WHERE ${where}`);
  const total = Number(counts[0].total), pageSize = 15, page = Math.min(input.page, Math.max(1, Math.ceil(total / pageSize)));
  const ids = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT r.id FROM time_off_request r JOIN employee e ON e.id = r.employeeId WHERE ${where}
    ORDER BY r.submittedAt DESC, r.id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
  const items = await tx.timeOffRequest.findMany({ where: { id: { in: ids.map(r => r.id) } }, select: adminRequestSelect, orderBy: [{ submittedAt: "desc" }, { id: "desc" }] });
  return { items, total, page, pageSize };
}

// Narrow document source; never include bank, contact, salary, credentials or documents.
const documentSourceSelect = {
  ...requestSelect, submittedById: true, reviewedById: true,
  employee: { select: { id: true, userId: true, fullName: true, employeeNumber: true, jobTitle: true } }, period: true,
  submittedBy: { select: { id: true, name: true, position: true } },
  reviewedBy: { select: { id: true, name: true, position: true } },
} satisfies Prisma.TimeOffRequestSelect;
export function findTimeOffDocumentSource(id: string, tx: DatabaseTransaction, ownerUserId?: string) {
  return tx.timeOffRequest.findFirst({ where: { id, ...(ownerUserId ? { employee: { userId: ownerUserId } } : {}) }, select: documentSourceSelect });
}
export type TimeOffDocumentSource = NonNullable<Awaited<ReturnType<typeof findTimeOffDocumentSource>>>;
export function findTimeOffDocument(requestId: string, type: "DRAFT" | "FINAL", version: number, tx: DatabaseTransaction) {
  return tx.timeOffDocument.findUnique({ where: { requestId_type_version: { requestId, type, version } } });
}
export function listTimeOffDocuments(requestId: string, tx: DatabaseTransaction) {
  return tx.timeOffDocument.findMany({ where: { requestId }, select: { id: true, type: true, version: true, templateVersion: true, generatedAt: true }, orderBy: [{ type: "desc" }, { version: "desc" }], take: 100 });
}
export function createTimeOffDocument(data: Prisma.TimeOffDocumentUncheckedCreateInput, tx: DatabaseTransaction) {
  return tx.timeOffDocument.create({ data, select: { id: true, type: true, version: true, templateVersion: true } });
}
export function findTimeOffDocumentActor(id: string, tx: DatabaseTransaction) {
  return tx.user.findUnique({ where: { id }, select: { id: true, name: true, position: true } });
}
export function findTimeOffApprovalAudit(id: string, tx: DatabaseTransaction) {
  return tx.auditLog.findFirst({ where: { entityType: "TimeOffRequest", entityId: id, action: "TIME_OFF_REQUEST_APPROVED" },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { actorId: true, metadata: true } });
}
