import { aggregateTimeOffTransactions, calculateLeaveBalance } from "@/lib/time-off/balance";
import { calendarDate, calendarDaysBetween } from "@/lib/time-off/calendar";
import { calculateEligibility, calculateRegularAccrual, currentPolicySnapshot, getPeriodStatus, resolveLeavePeriod, validatePeriodSnapshot, validatePolicySnapshot } from "@/lib/time-off/period";
import { requireIdentifier, timeOffError } from "@/lib/time-off/validation";
import type { AccrualResult, TimeOffBlockReason, TimeOffEngineInput, TimeOffEngineResult } from "@/types/time-off";

/** Pure preview, not authorization. Caller supplies complete, period-scoped records. */
export function calculateTimeOffBalance(input: TimeOffEngineInput): TimeOffEngineResult {
  calendarDate(input.evaluationDate);
  requireIdentifier(input.employeeId);
  if (typeof input.isEmployeeActive !== "boolean" || (input.mode !== "DERIVED" && input.mode !== "SNAPSHOT")) {
    timeOffError("INVALID_INPUT", "Explicit employee status and calculation mode are required.");
  }
  const snapshot = input.mode === "SNAPSHOT" ? input.periodSnapshot : null;
  const policy = snapshot ?? currentPolicySnapshot();
  validatePolicySnapshot(policy);
  // Snapshot takes precedence, even if the live joinDate has changed or is null.
  const joinDate = snapshot ? snapshot.startDateSnapshot : input.joinDate;
  const eligibility = calculateEligibility(joinDate, input.evaluationDate, policy.waitingPeriodMonths);
  const period = snapshot ? validatePeriodSnapshot(snapshot, input.employeeId)
    : joinDate === null ? null : resolveLeavePeriod(joinDate, input.evaluationDate);
  if (snapshot) eligibility.eligibilityDate = snapshot.eligibilityDate;
  const periodStatus = period ? getPeriodStatus(period, input.evaluationDate) : null;
  const emptyAccrual: AccrualResult = {
    accruedDays: 0, annualEntitlementDays: policy.annualEntitlementDays, accruedMonthCount: 0,
    remainingRegularAccrualDays: policy.annualEntitlementDays, lastAccrualDate: null,
    nextAccrualDate: null, isFullyAccrued: false, schedule: [],
  };
  const accrual = period && joinDate !== null
    ? calculateRegularAccrual(joinDate, period, input.evaluationDate, policy) : emptyAccrual;
  const totals = input.mode === "SNAPSHOT"
    ? aggregateTimeOffTransactions(input.employeeId, input.periodSnapshot.id, input.requests, input.adjustments)
    : { grossGrantDays: 0, reversedGrantDays: 0, netGrantDays: 0,
        grossDeductionDays: 0, reversedDeductionDays: 0, netDeductionDays: 0,
        adjustmentCount: 0, reversalCount: 0, approvedDays: 0, pendingDays: 0 };
  const balance = calculateLeaveBalance({ ...totals, regularAccruedDays: accrual.accruedDays,
    annualEntitlementDays: policy.annualEntitlementDays, isEligible: eligibility.isEligible, isCurrentPeriod: periodStatus === "ACTIVE" });
  const requestBlockReasons: TimeOffBlockReason[] = [];
  if (!input.isEmployeeActive) requestBlockReasons.push("EMPLOYEE_INACTIVE");
  if (eligibility.reason !== "ELIGIBLE") requestBlockReasons.push(eligibility.reason);
  if (periodStatus !== "ACTIVE") requestBlockReasons.push("NO_ACTIVE_PERIOD");
  if (balance.availableDays === 0) requestBlockReasons.push("NO_AVAILABLE_BALANCE");
  if (balance.integrityIssues.length) requestBlockReasons.push("BALANCE_INTEGRITY");
  const isExpired = periodStatus === "EXPIRED";
  const unreservedRemainingDays = Math.max(0, balance.rawAvailableDays);
  return {
    evaluationDate: input.evaluationDate, joinDate, policyVersion: policy.policyVersion,
    eligibility, period, periodStatus, accrual, balance,
    expiration: period ? {
      expirationDate: period.periodEnd, nextPeriodStart: period.nextPeriodStart,
      daysUntilExpiration: calendarDaysBetween(input.evaluationDate, period.periodEnd), isExpired,
      unreservedRemainingDays,
      potentialExpiredDays: isExpired ? Math.max(0, balance.effectiveEntitlementDays - totals.netDeductionDays - totals.approvedDays) : null,
      finalExpiredDays: isExpired && totals.pendingDays === 0 && balance.integrityIssues.length === 0 ? unreservedRemainingDays : null,
      hasUnresolvedPending: isExpired && totals.pendingDays > 0,
    } : null,
    canRequest: requestBlockReasons.length === 0, requestBlockReasons,
  };
}
