import "server-only";
import { randomUUID } from "node:crypto";
import { requireAdmin } from "@/lib/authorization/require-user";
import { ApplicationError } from "@/lib/errors/application-error";
import { getBusinessDate } from "@/lib/date-time/event-time";
import { calendarDateFromDatabase } from "@/lib/time-off/calendar";
import { calculateTimeOffBalance } from "@/lib/time-off/engine";
import { lockEmployeeAdminActor } from "@/services/employee.service";
import { lockEmployeeRecord } from "@/repositories/employee.repository";
import { createAuditRecord } from "@/repositories/audit.repository";
import * as repository from "@/repositories/time-off.repository";
import { timeOffAdjustmentSchema, timeOffCommitSchema, timeOffEmployeeId, timeOffListSchema, type TimeOffAdjustmentCommand } from "@/schemas/time-off-admin.schema";
import type { AdjustmentBalanceInput, TimeOffEngineResult } from "@/types/time-off";
import { fail, dateValue, calculate, ensureLimits, load, snapshotInput, persistDerivedPeriod, type Calculation } from "@/services/time-off-context";

function identity(employee: repository.TimeOffEmployeeRecord) {
  let joinDate: string | null = null;
  try { joinDate = employee.joinDate ? calendarDateFromDatabase(employee.joinDate) : null; }
  catch (error) { issue(error); } // Calculation separately reports malformed DATE as a blocking issue.
  return { id: employee.id, fullName: employee.fullName, employeeNumber: employee.employeeNumber,
    jobTitle: employee.jobTitle, employmentStatus: employee.employmentStatus,
    joinDate };
}
function issue(error: unknown): string {
  if (error instanceof ApplicationError && error.code.startsWith("TIME_OFF_")) return error.message;
  throw error;
}
export async function listTimeOffBalances(raw: unknown) {
  await requireAdmin();
  const query = timeOffListSchema.parse(raw), date = getBusinessDate(new Date());
  return repository.timeOffRead(async tx => {
    const ids = await repository.findTimeOffPopulation(query, tx);
    if (ids.length > 2000) fail("TIME_OFF_LIMIT", "More than 2,000 employees match. Narrow search or employment status to calculate complete summaries safely.");
    const rows: { employee: ReturnType<typeof identity>; result: TimeOffEngineResult | null; issue: string | null }[] = [];
    for (let offset = 0; offset < ids.length; offset += 100) {
      const batch = ids.slice(offset, offset + 100).map(r => r.id);
      const employees = await repository.findTimeOffEmployees(batch, tx);
      const periods = await repository.findCurrentTimeOffPeriods(batch, dateValue(date), tx);
      const ledger = await repository.findTimeOffLedger(periods.map(p => p.id), tx);
      ensureLimits(periods, ledger);
      const byId = new Map(employees.map(e => [e.id, e]));
      for (const id of batch) {
        const employee = byId.get(id);
        if (!employee) continue;
        try { const { result } = calculate(employee, periods, ledger, date); rows.push({ employee: identity(employee), result, issue: result.balance.integrityIssues.length ? "Negative raw balance requires review." : null }); }
        catch (error) { rows.push({ employee: identity(employee), result: null, issue: issue(error) }); }
      }
    }
    const filtered = rows.filter(r => query.eligibility === "ALL" || (query.eligibility === "BALANCE_ISSUE" ? Boolean(r.issue) : !r.issue && r.result?.eligibility.reason === query.eligibility));
    const summary = { total: filtered.length,
      eligible: filtered.filter(r => r.employee.employmentStatus === "ACTIVE" && !r.issue && r.result?.eligibility.isEligible).length,
      waiting: filtered.filter(r => r.employee.employmentStatus === "ACTIVE" && !r.issue && r.result?.eligibility.reason === "WAITING_PERIOD").length,
      available: filtered.reduce((sum, r) => sum + (r.employee.employmentStatus === "ACTIVE" && !r.issue ? r.result?.balance.availableDays ?? 0 : 0), 0) };
    const pages = Math.max(1, Math.ceil(filtered.length / query.pageSize)), page = Math.min(query.page, pages);
    return { items: filtered.slice((page - 1) * query.pageSize, page * query.pageSize), summary, page, pages, query, evaluationDate: date };
  });
}
export async function getTimeOffBalance(rawId: unknown, historyPage = 1) {
  await requireAdmin();
  const id = timeOffEmployeeId.parse(rawId), date = getBusinessDate(new Date());
  return repository.timeOffRead(async tx => {
    const employee = await repository.findTimeOffEmployee(id, tx);
    if (!employee) fail("TIME_OFF_NOT_FOUND", "Employee not found.");
    try {
      const { result, state, ledger } = await load(employee, date, tx);
      const reversals = new Map<string, number>();
      for (const row of ledger[1]) if (row.reversalOfId) reversals.set(row.reversalOfId, (reversals.get(row.reversalOfId) ?? 0) + Math.abs(row.adjustmentDays));
      const history = ledger[1].map(row => {
        const reversed = reversals.get(row.id) ?? 0;
        return { id: row.id, type: row.adjustmentType, days: row.adjustmentDays, reason: row.reason, actor: row.createdBy.name,
          createdAt: row.createdAt.toISOString(), originalId: row.reversalOfId, reversed,
          remaining: row.adjustmentType === "REVERSAL" ? 0 : Math.abs(row.adjustmentDays) - reversed };
      }).reverse();
      const pages = Math.max(1, Math.ceil(history.length / 15)), page = Math.min(Math.max(1, Number.isSafeInteger(historyPage) ? historyPage : 1), pages);
      return { employee: identity(employee), result, state, issue: result.balance.integrityIssues.length ? "Negative raw balance requires review." : null,
        history: history.slice((page - 1) * 15, page * 15), page, pages };
    } catch (error) { return { employee: identity(employee), result: null, state: null, issue: issue(error), history: [], page: 1, pages: 1 }; }
  });
}
function propose(calculation: Calculation, command: TimeOffAdjustmentCommand) {
  const { result } = calculation;
  if (!calculation.input.isEmployeeActive || !result.eligibility.isEligible || result.periodStatus !== "ACTIVE" || result.balance.integrityIssues.length) {
    fail("TIME_OFF_INVALID", "Ordinary adjustments require an active, eligible employee and an active period without balance issues.");
  }
  if (command.kind === "GRANT" && command.days > Math.max(0, result.accrual.annualEntitlementDays - result.accrual.accruedDays - result.balance.netGrantDays)) {
    fail("TIME_OFF_INVALID", "Grant exceeds the current annual entitlement headroom.");
  }
  const input = snapshotInput(calculation);
  let days = command.kind === "DEDUCTION" ? -command.days : command.days;
  if (command.kind === "REVERSAL") {
    const original = input.adjustments.find(a => a.id === command.originalId);
    if (!original || original.adjustmentType === "REVERSAL") fail("TIME_OFF_INVALID", "Original adjustment is unavailable in this employee's current period.");
    days = original.adjustmentDays > 0 ? -command.days : command.days;
  }
  const common = { id: randomUUID(), employeeId: input.employeeId, periodId: input.periodSnapshot.id, adjustmentDays: days };
  const proposed: AdjustmentBalanceInput = command.kind === "REVERSAL"
    ? { ...common, adjustmentType: "REVERSAL", reversalOfId: command.originalId ?? "" }
    : { ...common, adjustmentType: command.kind, reversalOfId: null };
  const projected = calculateTimeOffBalance({ ...input, adjustments: [...input.adjustments, proposed] });
  if (projected.balance.integrityIssues.length) fail("TIME_OFF_INVALID", "This adjustment would make the raw available balance negative.");
  return { input, proposed, projected };
}
export async function previewTimeOffAdjustment(rawId: unknown, raw: unknown) {
  await requireAdmin();
  const id = timeOffEmployeeId.parse(rawId), command = timeOffAdjustmentSchema.parse(raw), date = getBusinessDate(new Date());
  return repository.timeOffRead(async tx => {
    const employee = await repository.findTimeOffEmployee(id, tx);
    if (!employee) fail("TIME_OFF_NOT_FOUND", "Employee not found.");
    const current = await load(employee, date, tx), proposed = propose(current, command);
    return { expectedState: current.state, before: current.result.balance, after: proposed.projected.balance };
  });
}
export async function commitTimeOffAdjustment(rawId: unknown, raw: unknown) {
  const actor = await requireAdmin(), id = timeOffEmployeeId.parse(rawId), command = timeOffCommitSchema.parse(raw);
  return repository.timeOffTransaction(async tx => {
    // Contract for TO-4/5: User actor locks first (sorted if multiple), then Employee.
    await lockEmployeeAdminActor(actor.id, tx);
    await lockEmployeeRecord(id, tx);
    const date = getBusinessDate(new Date()); // capture after lock waits, including midnight rollover
    const employee = await repository.findTimeOffEmployee(id, tx);
    if (!employee) fail("TIME_OFF_NOT_FOUND", "Employee not found.");
    const current = await load(employee, date, tx);
    if (current.state !== command.expectedState) fail("TIME_OFF_CONFLICT", "Balance changed since preview. Reload and preview again.");
    const { input, proposed, projected } = propose(current, command);
    await persistDerivedPeriod(current, input, tx);
    await repository.createTimeOffAdjustment({ ...proposed, reason: command.reason, createdById: actor.id }, tx);
    await createAuditRecord({ actorId: actor.id, action: command.kind === "REVERSAL" ? "TIME_OFF_ADJUSTMENT_REVERSED" : command.kind === "GRANT" ? "TIME_OFF_BALANCE_GRANTED" : "TIME_OFF_BALANCE_DEDUCTED",
      entityType: "TimeOffAdjustment", entityId: proposed.id, metadata: { employeeId: id, periodId: proposed.periodId, adjustmentType: proposed.adjustmentType,
        adjustmentDays: proposed.adjustmentDays, reversalOfId: proposed.reversalOfId, reason: command.reason, evaluationDate: date,
        beforeBalance: current.result.balance.rawAvailableDays, afterBalance: projected.balance.rawAvailableDays,
        beforeEntitlement: current.result.balance.effectiveEntitlementDays, afterEntitlement: projected.balance.effectiveEntitlementDays } }, tx);
    return { result: projected, adjustmentId: proposed.id };
  });
}
