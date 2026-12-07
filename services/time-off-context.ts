import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { ApplicationError } from "@/lib/errors/application-error";
import { calendarDateFromDatabase } from "@/lib/time-off/calendar";
import { calculateTimeOffBalance } from "@/lib/time-off/engine";
import { currentPolicySnapshot, validatePeriodSnapshot } from "@/lib/time-off/period";
import * as repository from "@/repositories/time-off.repository";
import type { AdjustmentBalanceInput, TimeOffEngineInput, TimeOffEngineResult } from "@/types/time-off";
import type { TimeOffPeriod } from "@/generated/prisma/client";
import type { DatabaseTransaction } from "@/lib/db/transaction";

export function fail(code: string, message: string): never { throw new ApplicationError(code, message); }
export const dateValue = (date: string) => new Date(`${date}T00:00:00.000Z`);
export function snapshot(row: TimeOffPeriod) {
  return { ...row, periodStart: calendarDateFromDatabase(row.periodStart), periodEnd: calendarDateFromDatabase(row.periodEnd),
    startDateSnapshot: calendarDateFromDatabase(row.startDateSnapshot), eligibilityDate: calendarDateFromDatabase(row.eligibilityDate) };
}
export function adjustment(row: repository.TimeOffLedger[1][number]): AdjustmentBalanceInput {
  const common = { id: row.id, employeeId: row.employeeId, periodId: row.periodId, adjustmentDays: row.adjustmentDays };
  if (row.adjustmentType === "REVERSAL") {
    if (!row.reversalOfId) fail("TIME_OFF_INVALID_LEDGER", "Reversal reference is missing.");
    return { ...common, adjustmentType: "REVERSAL", reversalOfId: row.reversalOfId };
  }
  if (row.reversalOfId !== null) fail("TIME_OFF_INVALID_LEDGER", "Original adjustment contains a reversal reference.");
  return { ...common, adjustmentType: row.adjustmentType, reversalOfId: null };
}
export type Calculation = { input: TimeOffEngineInput; result: TimeOffEngineResult; state: string };
export function calculate(employee: repository.TimeOffEmployeeRecord, periods: TimeOffPeriod[], ledger: repository.TimeOffLedger, date: string): Calculation {
  const current = periods.filter(p => p.employeeId === employee.id);
  if (current.length > 1) fail("TIME_OFF_INVALID_PERIOD", "Overlapping Time Off periods require administrative review.");
  const joinDate = employee.joinDate ? calendarDateFromDatabase(employee.joinDate) : null;
  // A changed live anchor must not silently derive a fresh balance alongside existing history.
  const latest = employee.timeOffPeriods[0];
  if (latest) {
    validatePeriodSnapshot(snapshot(latest), employee.id);
    if (calendarDateFromDatabase(latest.startDateSnapshot) !== joinDate || calendarDateFromDatabase(latest.periodStart) > date) {
      fail("TIME_OFF_INVALID_SNAPSHOT", "Employment date or future period conflicts with persisted Time Off history.");
    }
  }
  const common = { employeeId: employee.id, joinDate, evaluationDate: date, isEmployeeActive: employee.employmentStatus === "ACTIVE" };
  const period = current[0];
  const requests = period ? ledger[0].filter(r => r.periodId === period.id) : [];
  if (requests.some(r => r.employeeId !== employee.id)) fail("TIME_OFF_INVALID_LEDGER", "Request ownership does not match the period.");
  const rows = period ? ledger[1].filter(a => a.periodId === period.id) : [];
  const input: TimeOffEngineInput = period ? { ...common, mode: "SNAPSHOT", periodSnapshot: snapshot(period), requests, adjustments: rows.map(adjustment) }
    : { ...common, mode: "DERIVED" };
  const result = calculateTimeOffBalance(input);
  if (period && result.joinDate !== joinDate) fail("TIME_OFF_INVALID_SNAPSHOT", "Employment date differs from the current period snapshot.");
  const state = createHash("sha256").update(JSON.stringify({ input, employeeVersion: employee.version })).digest("hex");
  return { input, result, state };
}
export function ensureLimits(periods: TimeOffPeriod[], ledger: repository.TimeOffLedger) {
  if (periods.length > 200 || ledger.some(rows => rows.length > 5000)) fail("TIME_OFF_LIMIT", "Time Off data exceeds the safe calculation limit. Narrow the population or request administrative review; no partial balance is shown.");
}
export async function load(employee: repository.TimeOffEmployeeRecord, date: string, tx: DatabaseTransaction) {
  const periods = await repository.findCurrentTimeOffPeriods([employee.id], dateValue(date), tx);
  const ledger = await repository.findTimeOffLedger(periods.map(p => p.id), tx);
  ensureLimits(periods, ledger);
  return { ...calculate(employee, periods, ledger, date), ledger };
}
export function snapshotInput(calculation: Calculation): Extract<TimeOffEngineInput, { mode: "SNAPSHOT" }> {
  if (calculation.input.mode === "SNAPSHOT") return calculation.input;
  const { period, joinDate, eligibility } = calculation.result;
  if (!period || !joinDate || !eligibility.eligibilityDate) fail("TIME_OFF_INVALID", "Current period is unavailable.");
  return { ...calculation.input, mode: "SNAPSHOT",
    periodSnapshot: { id: randomUUID(), employeeId: calculation.input.employeeId, ...period,
      startDateSnapshot: joinDate, eligibilityDate: eligibility.eligibilityDate, ...currentPolicySnapshot() },
    requests: [], adjustments: [] };
}
export async function persistDerivedPeriod(calculation: Calculation, input: Extract<TimeOffEngineInput, { mode: "SNAPSHOT" }>, tx: DatabaseTransaction) {
  if (calculation.input.mode !== "DERIVED") return;
  const p = input.periodSnapshot;
  await repository.createTimeOffPeriod({ id: p.id, employeeId: input.employeeId,
    periodStart: dateValue(p.periodStart), periodEnd: dateValue(p.periodEnd), startDateSnapshot: dateValue(p.startDateSnapshot),
    eligibilityDate: dateValue(p.eligibilityDate), policyVersion: p.policyVersion,
    monthlyAccrualDays: p.monthlyAccrualDays, annualEntitlementDays: p.annualEntitlementDays, waitingPeriodMonths: p.waitingPeriodMonths }, tx);
}
