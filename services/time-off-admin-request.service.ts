import "server-only";
import { z } from "zod";
import { requireAdmin } from "@/lib/authorization/require-user";
import { ApplicationError } from "@/lib/errors/application-error";
import { getBusinessDate } from "@/lib/date-time/event-time";
import { calendarDateFromDatabase } from "@/lib/time-off/calendar";
import { calculateTimeOffBalance } from "@/lib/time-off/engine";
import { validatePeriodSnapshot } from "@/lib/time-off/period";
import { lockEmployeeAdminActor } from "@/services/employee.service";
import { lockEmployeeRecord } from "@/repositories/employee.repository";
import { createAuditRecord } from "@/repositories/audit.repository";
import * as repository from "@/repositories/time-off.repository";
import { fail, load, snapshot, adjustment, ensureLimits } from "@/services/time-off-context";
import { createLockedTimeOffRequest } from "@/services/time-off-request-context";
import { createFinalLeaveSnapshot } from "@/services/time-off-document-context";
import { timeOffReviewListSchema, timeOffOnBehalfSchema, timeOffDecisionSchema } from "@/schemas/time-off-review.schema";
import { timeOffRequestId } from "@/schemas/time-off-request.schema";
import { toAdminTimeOffRequest } from "@/mappers/time-off-admin-request.mapper";
import type { DatabaseTransaction } from "@/lib/db/transaction";
import type { Prisma } from "@/generated/prisma/client";
import type { TimeOffRequestStatus } from "@/types/time-off";

type Row = repository.AdminTimeOffRequest;
function checkPeriod(row: Row) {
  if (row.period.employeeId !== row.employeeId || row.period.id !== row.periodId) fail("TIME_OFF_INVALID", "Request period ownership requires review.");
}
function validDates(row: Row, today: string) {
  checkPeriod(row);
  const period = validatePeriodSnapshot(snapshot(row.period), row.employeeId);
  const dates = row.dates.map(d => calendarDateFromDatabase(d.leaveDate));
  if (row.leaveType !== "ANNUAL_LEAVE" || !Number.isSafeInteger(row.totalDays) || row.totalDays < 1 || row.totalDays > 12 || dates.length !== row.totalDays || new Set(dates).size !== dates.length || dates.some(d => d < period.periodStart || d > period.periodEnd)) fail("TIME_OFF_INVALID", "Request dates or original period are inconsistent. Administrative review is required.");
  if (dates.some(d => d < today)) fail("TIME_OFF_INVALID", "A leave date has passed. Approval and ordinary Approved cancellation are unavailable; reject or cancel a Pending request instead.");
  return dates;
}
async function approveProjection(row: Row, employee: repository.TimeOffEmployeeRecord, today: string, tx: DatabaseTransaction) {
  validDates(row, today);
  const current = await load(employee, today, tx);
  if (employee.employmentStatus !== "ACTIVE" || !current.result.eligibility.isEligible || current.result.periodStatus !== "ACTIVE" || current.input.mode !== "SNAPSHOT" || current.input.periodSnapshot.id !== row.periodId || current.result.balance.integrityIssues.length) fail("TIME_OFF_INVALID", "Approval requires active employment, eligibility, the original active period and a healthy balance.");
  if (await repository.findActiveTimeOffDateConflict(row.employeeId, row.dates.map(d => d.leaveDate), tx, row.id)) fail("TIME_OFF_CONFLICT", "Requested dates overlap another Pending or Approved request.");
  if (current.input.requests.filter(r => r.id === row.id && r.status === "PENDING" && r.totalDays === row.totalDays).length !== 1) fail("TIME_OFF_INVALID", "The original reservation cannot be verified.");
  const after = calculateTimeOffBalance({ ...current.input, requests: current.input.requests.map(r => r.id === row.id ? { ...r, status: "APPROVED" as const } : r) });
  if (after.balance.integrityIssues.length || after.balance.rawAvailableDays !== current.result.balance.rawAvailableDays) fail("TIME_OFF_INVALID", "Projected approval balance requires review.");
  return { beforeRaw: current.result.balance.rawAvailableDays, afterRaw: after.balance.rawAvailableDays };
}
async function originalImpact(row: Row, today: string, status: TimeOffRequestStatus, tx: DatabaseTransaction) {
  try {
    const ledger = await repository.findTimeOffLedger([row.periodId], tx);
    ensureLimits([row.period], ledger);
    if (ledger[0].some(r => r.employeeId !== row.employeeId) || ledger[0].filter(r => r.id === row.id && r.status === row.status && r.totalDays === row.totalDays).length !== 1) fail("TIME_OFF_INVALID", "Original commitment cannot be verified.");
    const input = { mode: "SNAPSHOT" as const, employeeId: row.employeeId, joinDate: null, evaluationDate: today,
      isEmployeeActive: row.employee.employmentStatus === "ACTIVE", periodSnapshot: snapshot(row.period), requests: ledger[0], adjustments: ledger[1].map(adjustment) };
    const before = calculateTimeOffBalance(input), after = calculateTimeOffBalance({ ...input, requests: input.requests.map(r => r.id === row.id ? { ...r, status } : r) });
    if (before.balance.integrityIssues.length || after.balance.integrityIssues.length) return null;
    return { beforeRaw: before.balance.rawAvailableDays, afterRaw: after.balance.rawAvailableDays };
  } catch (error) { if (error instanceof ApplicationError && error.code.startsWith("TIME_OFF_")) return null; throw error; }
}
export async function listAdminTimeOffRequests(raw: unknown) {
  await requireAdmin(); const query = timeOffReviewListSchema.parse(raw);
  return repository.timeOffRead(async tx => { const data = await repository.listAdminTimeOffRequests(query, tx); return { ...data, items: data.items.map(toAdminTimeOffRequest), query }; });
}
export async function getTimeOffEmployeeOptions(raw: unknown) {
  await requireAdmin(); const search = z.string().trim().max(100).parse(raw);
  return repository.timeOffRead(tx => repository.findTimeOffEmployeeOptions(search, tx));
}
export async function getAdminTimeOffRequest(rawId: unknown) {
  await requireAdmin(); const id = timeOffRequestId.parse(rawId);
  return repository.timeOffRead(async tx => {
    const row = await repository.findAdminTimeOffRequest(id, tx);
    if (!row) fail("TIME_OFF_NOT_FOUND", "Request not found.");
    checkPeriod(row);
    const today = getBusinessDate(new Date()), employee = await repository.findTimeOffEmployee(row.employeeId, tx);
    if (!employee) fail("TIME_OFF_NOT_FOUND", "Employee not found.");
    let approvalIssue: string | null = null, cancellationIssue: string | null = null;
    if (row.status === "PENDING") {
      try { await approveProjection(row, employee, today, tx); }
      catch (error) { if (error instanceof ApplicationError && error.code.startsWith("TIME_OFF_")) approvalIssue = error.message; else throw error; }
    }
    if (row.status === "APPROVED") {
      try { validDates(row, today); }
      catch (error) { if (error instanceof ApplicationError && error.code.startsWith("TIME_OFF_")) cancellationIssue = error.message; else throw error; }
    }
    const audit = await repository.findTimeOffSubmissionAudit(id, tx), metadata = audit?.metadata;
    const mode = metadata && typeof metadata === "object" && !Array.isArray(metadata) ? metadata.submissionMode : null;
    return { request: toAdminTimeOffRequest(row), today, approvalIssue, cancellationIssue,
      submissionMode: mode === "USER" ? "Employee submission" : mode === "ADMIN_ON_BEHALF" ? "ADMIN on behalf" : "Submission origin not recorded",
      originalBalance: await originalImpact(row, today, row.status, tx) };
  });
}
export async function submitAdminTimeOffRequest(raw: unknown) {
  const actor = await requireAdmin(), command = timeOffOnBehalfSchema.parse(raw);
  return repository.timeOffTransaction(async tx => {
    await lockEmployeeAdminActor(actor.id, tx);
    await lockEmployeeRecord(command.employeeId, tx);
    const employee = await repository.findTimeOffEmployee(command.employeeId, tx);
    if (!employee) fail("TIME_OFF_NOT_FOUND", "Employee not found.");
    const now = new Date(), today = getBusinessDate(now);
    return createLockedTimeOffRequest(employee, command, actor.id, now, today, "ADMIN_ON_BEHALF", tx);
  });
}
export async function decideAdminTimeOffRequest(rawId: unknown, raw: unknown) {
  const actor = await requireAdmin(), id = timeOffRequestId.parse(rawId), command = timeOffDecisionSchema.parse(raw);
  return repository.timeOffTransaction(async tx => {
    await lockEmployeeAdminActor(actor.id, tx);
    const preliminary = await repository.findAdminTimeOffRequest(id, tx);
    if (!preliminary) fail("TIME_OFF_NOT_FOUND", "Request not found.");
    await lockEmployeeRecord(preliminary.employeeId, tx);
    const row = await repository.findAdminTimeOffRequest(id, tx), employee = await repository.findTimeOffEmployee(preliminary.employeeId, tx);
    if (!row || !employee || row.employeeId !== preliminary.employeeId) fail("TIME_OFF_CONFLICT", "Request changed. Reload before continuing.");
    checkPeriod(row);
    const now = new Date(), today = getBusinessDate(now);
    if (row.version !== command.version || (row.status !== "PENDING" && !(command.action === "CANCEL" && row.status === "APPROVED"))) fail("TIME_OFF_CONFLICT", "Request changed or is terminal. Reload before continuing.");
    const next = command.action === "APPROVE" ? "APPROVED" : command.action === "REJECT" ? "REJECTED" : "CANCELLED";
    if (command.action === "CANCEL" && row.status === "APPROVED") validDates(row, today);
    const impact = command.action === "APPROVE" ? await approveProjection(row, employee, today, tx) : await originalImpact(row, today, next, tx);
    const data: Prisma.TimeOffRequestUncheckedUpdateManyInput = command.action === "CANCEL" ? { status: next, cancelledById: actor.id, cancelledAt: now, cancellationReason: command.reason }
      : { status: next, reviewedById: actor.id, reviewedAt: now, ...(command.action === "REJECT" ? { rejectionReason: command.reason } : {}) };
    const updated = await repository.decideTimeOffRequest(id, row.employeeId, row.status, command.version, data, tx);
    if (updated.count !== 1) fail("TIME_OFF_CONFLICT", "Request changed. Reload before continuing.");
    const document = command.action === "APPROVE" ? await createFinalLeaveSnapshot(id, actor.id, now, false, tx) : null;
    await createAuditRecord({ actorId: actor.id, action: `TIME_OFF_REQUEST_${next}`, entityType: "TimeOffRequest", entityId: id,
      metadata: { employeeId: row.employeeId, periodId: row.periodId, requestNumber: row.requestNumber, fromStatus: row.status, toStatus: next,
        previousVersion: row.version, newVersion: row.version + 1, totalDays: row.totalDays, dates: row.dates.map(d => calendarDateFromDatabase(d.leaveDate)),
        reason: command.action === "APPROVE" ? null : command.reason, manualReviewAcknowledged: command.action === "APPROVE", originalPeriodBalanceImpact: impact, evaluationDate: today, document } }, tx);
    return { id, status: next };
  });
}
