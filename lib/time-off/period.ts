import { addCalendarDays, annualAnniversary, calendarDate, monthlyAnniversary } from "@/lib/time-off/calendar";
import { TIME_OFF_POLICY } from "@/lib/time-off/policy";
import { requireIdentifier, requireInteger, timeOffError } from "@/lib/time-off/validation";
import type { AccrualResult, CalendarDate, EligibilityResult, LeavePeriod, LeavePeriodStatus, TimeOffPeriodSnapshot, TimeOffPolicySnapshot } from "@/types/time-off";

// Explicit immutable version interpretation; changing current policy must not rewrite V1.
export function validatePolicySnapshot(policy: TimeOffPolicySnapshot): void {
  if (policy.policyVersion !== "1.0") timeOffError("UNSUPPORTED_POLICY", "Time Off policy version is not supported.");
  if (policy.monthlyAccrualDays !== 1 || policy.annualEntitlementDays !== 12 || policy.waitingPeriodMonths !== 3) {
    timeOffError("INVALID_POLICY", "Time Off policy snapshot does not match its version.");
  }
}

export function currentPolicySnapshot(): TimeOffPolicySnapshot {
  return {
    policyVersion: TIME_OFF_POLICY.version,
    monthlyAccrualDays: TIME_OFF_POLICY.monthlyAccrualDays,
    annualEntitlementDays: TIME_OFF_POLICY.annualEntitlementDays,
    waitingPeriodMonths: TIME_OFF_POLICY.waitingPeriodMonths,
  };
}

export function calculateEligibility(joinDate: CalendarDate | null, evaluationDate: CalendarDate,
  waitingPeriodMonths: number): EligibilityResult {
  calendarDate(evaluationDate);
  requireInteger(waitingPeriodMonths);
  if (joinDate === null) return { eligibilityDate: null, isEligible: false, reason: "JOIN_DATE_REQUIRED" };
  const eligibilityDate = monthlyAnniversary(joinDate, waitingPeriodMonths);
  const reason = evaluationDate < joinDate ? "EMPLOYMENT_NOT_STARTED"
    : evaluationDate < eligibilityDate ? "WAITING_PERIOD" : "ELIGIBLE";
  return { eligibilityDate, isEligible: reason === "ELIGIBLE", reason };
}

export function resolveLeavePeriod(joinDate: CalendarDate, evaluationDate: CalendarDate): LeavePeriod | null {
  calendarDate(joinDate);
  calendarDate(evaluationDate);
  if (evaluationDate < joinDate) return null;
  let offset = Number(evaluationDate.slice(0, 4)) - Number(joinDate.slice(0, 4));
  if (annualAnniversary(joinDate, offset) > evaluationDate) offset -= 1;
  const periodStart = annualAnniversary(joinDate, offset);
  const nextPeriodStart = annualAnniversary(joinDate, offset + 1);
  return { periodNumber: offset + 1, periodStart, periodEnd: addCalendarDays(nextPeriodStart, -1), nextPeriodStart };
}

export function validatePeriodSnapshot(snapshot: TimeOffPeriodSnapshot, employeeId: string): LeavePeriod {
  validatePolicySnapshot(snapshot);
  requireIdentifier(employeeId);
  requireIdentifier(snapshot.id);
  requireIdentifier(snapshot.employeeId);
  if (employeeId !== snapshot.employeeId) timeOffError("PERIOD_OWNER_MISMATCH", "Time Off period belongs to a different employee.");
  calendarDate(snapshot.periodStart);
  calendarDate(snapshot.periodEnd);
  calendarDate(snapshot.eligibilityDate);
  const period = resolveLeavePeriod(snapshot.startDateSnapshot, snapshot.periodStart);
  const eligibility = calculateEligibility(snapshot.startDateSnapshot, snapshot.periodStart, snapshot.waitingPeriodMonths);
  if (!period || period.periodStart !== snapshot.periodStart || period.periodEnd !== snapshot.periodEnd
    || eligibility.eligibilityDate !== snapshot.eligibilityDate) {
    timeOffError("INVALID_SNAPSHOT", "Time Off historical boundaries or eligibility are inconsistent.");
  }
  return period;
}

export function getPeriodStatus(period: LeavePeriod, evaluationDate: CalendarDate): LeavePeriodStatus {
  calendarDate(evaluationDate);
  calendarDate(period.periodStart);
  calendarDate(period.periodEnd);
  calendarDate(period.nextPeriodStart);
  requireInteger(period.periodNumber, 1);
  if (period.periodStart > period.periodEnd || addCalendarDays(period.periodEnd, 1) !== period.nextPeriodStart) {
    timeOffError("INVALID_PERIOD", "Time Off period boundaries are inconsistent.");
  }
  return evaluationDate < period.periodStart ? "UPCOMING" : evaluationDate > period.periodEnd ? "EXPIRED" : "ACTIVE";
}

export function calculateRegularAccrual(joinDate: CalendarDate, period: LeavePeriod,
  evaluationDate: CalendarDate, policy: TimeOffPolicySnapshot): AccrualResult {
  validatePolicySnapshot(policy);
  getPeriodStatus(period, evaluationDate);
  const expected = resolveLeavePeriod(joinDate, period.periodStart);
  if (!expected || expected.periodNumber !== period.periodNumber || expected.periodStart !== period.periodStart
    || expected.periodEnd !== period.periodEnd) timeOffError("INVALID_PERIOD", "Period does not match the original anniversary anchor.");
  // Exactly twelve original-anchor events; no iteration across employment history.
  const schedule = Array.from({ length: 12 }, (_, index) => {
    const accrualDate = monthlyAnniversary(joinDate, (period.periodNumber - 1) * 12 + index);
    return { monthNumber: index + 1, accrualDate, accruedDays: (index + 1) * policy.monthlyAccrualDays,
      isAccrued: accrualDate <= evaluationDate };
  });
  const accrued = schedule.filter(entry => entry.isAccrued);
  const accruedDays = Math.min(policy.annualEntitlementDays, accrued.length * policy.monthlyAccrualDays);
  return {
    accruedDays, annualEntitlementDays: policy.annualEntitlementDays, accruedMonthCount: accrued.length,
    remainingRegularAccrualDays: policy.annualEntitlementDays - accruedDays,
    lastAccrualDate: accrued.at(-1)?.accrualDate ?? null,
    nextAccrualDate: schedule.find(entry => !entry.isAccrued)?.accrualDate ?? null,
    isFullyAccrued: accruedDays === policy.annualEntitlementDays, schedule,
  };
}
