import "server-only";
import { createLockedTimeOffRequest } from "@/services/time-off-request-context";
import { requireTimeOffUser } from "@/lib/time-off/user-access";
import { ApplicationError } from "@/lib/errors/application-error";
import { getBusinessDate } from "@/lib/date-time/event-time";
import { calculateTimeOffBalance } from "@/lib/time-off/engine";
import { lockActiveAttendanceUser } from "@/services/attendance-context";
import { lockEmployeeRecord } from "@/repositories/employee.repository";
import { createAuditRecord } from "@/repositories/audit.repository";
import * as repository from "@/repositories/time-off.repository";
import { load, fail, snapshot, adjustment, ensureLimits } from "@/services/time-off-context";
import { createTimeOffRequestSchema, cancelTimeOffRequestSchema, timeOffHistorySchema, timeOffRequestId } from "@/schemas/time-off-request.schema";
import { toUserTimeOffRequest } from "@/mappers/time-off-request.mapper";
import type { DatabaseTransaction } from "@/lib/db/transaction";

async function lockOwner(actorId: string, tx: DatabaseTransaction) {
  const actor = await lockActiveAttendanceUser(actorId, tx);
  if (actor.role !== "USER") fail("FORBIDDEN", "Time Off self-service requires a USER account.");
  const linked = await repository.findLinkedTimeOffEmployee(actorId, tx);
  if (!linked) fail("TIME_OFF_NOT_FOUND", "No Employee profile is linked to this account. Contact ADMIN.");
  await lockEmployeeRecord(linked.id, tx);
  const employee = await repository.findLinkedTimeOffEmployee(actorId, tx);
  if (!employee || employee.id !== linked.id || employee.userId !== actorId) fail("TIME_OFF_CONFLICT", "Employee association changed. Reload before continuing.");
  return employee;
}
export async function getMyTimeOff(raw: unknown = {}) {
  const actor = await requireTimeOffUser(), query = timeOffHistorySchema.parse(raw);
  const date = getBusinessDate(new Date());
  return repository.timeOffRead(async tx => {
    const employee = await repository.findLinkedTimeOffEmployee(actor.id, tx);
    if (!employee) return null;
    const history = await repository.listOwnedTimeOffRequests(employee.id, query.page, query.status, tx);
    let result: Awaited<ReturnType<typeof load>>["result"] | null = null, issue: string | null = null;
    try {
      result = (await load(employee, date, tx)).result;
      if (result.balance.integrityIssues.length) issue = "Your balance requires ADMIN review. New requests are unavailable.";
    }
    catch (error) { if (error instanceof ApplicationError && error.code.startsWith("TIME_OFF_")) issue = "Your balance requires ADMIN review. New requests are unavailable."; else throw error; }
    return { employee: { fullName: employee.fullName, active: employee.employmentStatus === "ACTIVE" }, result, issue,
      history: { ...history, items: history.items.map(toUserTimeOffRequest) }, query };
  });
}
export async function getMyTimeOffRequest(rawId: unknown) {
  const actor = await requireTimeOffUser(), id = timeOffRequestId.parse(rawId);
  return repository.timeOffRead(async tx => {
    const employee = await repository.findLinkedTimeOffEmployee(actor.id, tx);
    const request = employee ? await repository.findOwnedTimeOffRequest(id, employee.id, tx) : null;
    if (!request) fail("TIME_OFF_NOT_FOUND", "Request not found.");
    return toUserTimeOffRequest(request);
  });
}
export async function submitMyTimeOffRequest(raw: unknown) {
  const actor = await requireTimeOffUser(), command = createTimeOffRequestSchema.parse(raw);
  return repository.timeOffTransaction(async tx => {
    const employee = await lockOwner(actor.id, tx), now = new Date(), today = getBusinessDate(now);
    return createLockedTimeOffRequest(employee, command, actor.id, now, today, "USER", tx);
  });
}
export async function cancelMyTimeOffRequest(rawId: unknown, raw: unknown) {
  const actor = await requireTimeOffUser(), id = timeOffRequestId.parse(rawId), command = cancelTimeOffRequestSchema.parse(raw);
  return repository.timeOffTransaction(async tx => {
    const employee = await lockOwner(actor.id, tx), now = new Date(), today = getBusinessDate(now);
    const request = await repository.findOwnedTimeOffRequest(id, employee.id, tx);
    if (!request) fail("TIME_OFF_NOT_FOUND", "Request not found.");
    if (request.status !== "PENDING" || request.version !== command.version) fail("TIME_OFF_CONFLICT", "Request changed or is no longer Pending. Reload before continuing.");
    const period = await repository.findOwnedTimeOffPeriod(request.periodId, employee.id, tx);
    if (!period) fail("TIME_OFF_INVALID", "Request period requires ADMIN review.");
    // Historical/expired/inactive cancellation does not require current eligibility.
    // Engine impact is optional evidence; corrupt ledgers must not trap a Pending reservation.
    let impact: { beforeRaw: number; afterRaw: number } | null = null;
    try {
      const ledger = await repository.findTimeOffLedger([period.id], tx);
      ensureLimits([period], ledger);
      if (ledger[0].some(r => r.employeeId !== employee.id)) fail("TIME_OFF_INVALID_LEDGER", "Period ownership mismatch.");
      const input = { mode: "SNAPSHOT" as const, employeeId: employee.id, joinDate: null, evaluationDate: today,
        isEmployeeActive: employee.employmentStatus === "ACTIVE", periodSnapshot: snapshot(period), requests: ledger[0], adjustments: ledger[1].map(adjustment) };
      const before = calculateTimeOffBalance(input), after = calculateTimeOffBalance({ ...input, requests: input.requests.map(r => r.id === id ? { ...r, status: "CANCELLED" as const } : r) });
      impact = { beforeRaw: before.balance.rawAvailableDays, afterRaw: after.balance.rawAvailableDays };
    } catch (error) { if (!(error instanceof ApplicationError && error.code.startsWith("TIME_OFF_"))) throw error; }
    const updated = await repository.cancelTimeOffRequest(id, employee.id, command.version, actor.id, command.reason, now, tx);
    if (updated.count !== 1) fail("TIME_OFF_CONFLICT", "Request changed. Reload before continuing.");
    await createAuditRecord({ actorId: actor.id, action: "TIME_OFF_REQUEST_CANCELLED", entityType: "TimeOffRequest", entityId: id,
      metadata: { employeeId: employee.id, periodId: period.id, requestNumber: request.requestNumber, fromStatus: "PENDING", toStatus: "CANCELLED",
        totalDays: request.totalDays, dates: toUserTimeOffRequest(request).dates, cancellationReason: command.reason, originalPeriodBalanceImpact: impact, evaluationDate: today } }, tx);
    return { id, status: "CANCELLED" as const };
  });
}
