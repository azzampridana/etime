import { requireIdentifier, requireInteger, timeOffError } from "@/lib/time-off/validation";
import { TIME_OFF_POLICY } from "@/lib/time-off/policy";
import type { AdjustmentBalanceInput, RequestBalanceInput, TimeOffAdjustmentTotals, TimeOffBalanceResult, TimeOffBalanceTotals } from "@/types/time-off";

/** Complete employee/period set; originals can appear after their reversals. */
export function aggregateTimeOffAdjustments(employeeId: string, periodId: string,
  adjustments: readonly AdjustmentBalanceInput[]): TimeOffAdjustmentTotals {
  requireIdentifier(employeeId);
  requireIdentifier(periodId);
  const byId = new Map<string, AdjustmentBalanceInput>();
  const reversedById = new Map<string, number>();
  const totals: TimeOffAdjustmentTotals = {
    grossGrantDays: 0, reversedGrantDays: 0, netGrantDays: 0,
    grossDeductionDays: 0, reversedDeductionDays: 0, netDeductionDays: 0,
    adjustmentCount: 0, reversalCount: 0,
  };
  for (const row of adjustments) {
    requireIdentifier(row.id);
    requireIdentifier(row.employeeId);
    requireIdentifier(row.periodId);
    if (row.employeeId !== employeeId) timeOffError("ADJUSTMENT_OWNER_MISMATCH", "Adjustment belongs to a different employee.");
    if (row.periodId !== periodId) timeOffError("CROSS_PERIOD_INPUT", "Adjustments must belong to the selected period.");
    if (byId.has(row.id)) timeOffError("DUPLICATE_INPUT", "Duplicate Time Off adjustment supplied.");
    requireInteger(row.adjustmentDays, -Number.MAX_SAFE_INTEGER);
    if (row.adjustmentDays === 0) timeOffError("INVALID_NUMBER", "Time Off adjustment cannot be zero.");
    switch (row.adjustmentType) {
      case "GRANT":
      case "DEDUCTION":
        if (row.reversalOfId !== null) timeOffError("INVALID_REVERSAL_REFERENCE", "Original adjustments cannot reference another adjustment.");
        if ((row.adjustmentType === "GRANT" && row.adjustmentDays < 0)
          || (row.adjustmentType === "DEDUCTION" && row.adjustmentDays > 0)) {
          timeOffError("INVALID_ADJUSTMENT_SIGN", "Adjustment sign does not match its type.");
        }
        break;
      case "REVERSAL":
        requireIdentifier(row.reversalOfId);
        if (row.reversalOfId === row.id) timeOffError("INVALID_REVERSAL_REFERENCE", "An adjustment cannot reverse itself.");
        break;
      default: timeOffError("INVALID_ADJUSTMENT_TYPE", "Time Off adjustment type is invalid.");
    }
    byId.set(row.id, row);
    totals.adjustmentCount = requireInteger(totals.adjustmentCount + 1);
  }
  for (const row of adjustments) {
    if (row.adjustmentType !== "REVERSAL") continue;
    const original = byId.get(row.reversalOfId);
    if (!original) timeOffError("MISSING_REVERSAL_ORIGINAL", "The complete adjustment set must include the original record.");
    // Both rows were already checked against the explicit employee and period scope.
    // Rejecting reversal targets also rejects cycles without graph traversal.
    if (original.adjustmentType === "REVERSAL") timeOffError("INVALID_REVERSAL_REFERENCE", "A reversal cannot reverse another reversal.");
    if ((row.adjustmentDays > 0) === (original.adjustmentDays > 0)) {
      timeOffError("INVALID_REVERSAL_SIGN", "Reversal sign must oppose the original adjustment.");
    }
    const reversed = requireInteger((reversedById.get(original.id) ?? 0) + Math.abs(row.adjustmentDays));
    if (reversed > Math.abs(original.adjustmentDays)) timeOffError("OVER_REVERSAL", "Reversals exceed the original adjustment amount.");
    reversedById.set(original.id, reversed);
    totals.reversalCount = requireInteger(totals.reversalCount + 1);
  }
  for (const row of adjustments) {
    if (row.adjustmentType === "REVERSAL") continue;
    const magnitude = Math.abs(row.adjustmentDays);
    const reversed = reversedById.get(row.id) ?? 0;
    if (row.adjustmentType === "GRANT") {
      totals.grossGrantDays = requireInteger(totals.grossGrantDays + magnitude);
      totals.reversedGrantDays = requireInteger(totals.reversedGrantDays + reversed);
    } else {
      totals.grossDeductionDays = requireInteger(totals.grossDeductionDays + magnitude);
      totals.reversedDeductionDays = requireInteger(totals.reversedDeductionDays + reversed);
    }
  }
  totals.netGrantDays = totals.grossGrantDays - totals.reversedGrantDays;
  totals.netDeductionDays = totals.grossDeductionDays - totals.reversedDeductionDays;
  return totals;
}

export function aggregateTimeOffTransactions(employeeId: string, periodId: string, requests: readonly RequestBalanceInput[],
  adjustments: readonly AdjustmentBalanceInput[]): TimeOffBalanceTotals {
  requireIdentifier(periodId);
  const totals: TimeOffBalanceTotals = {
    ...aggregateTimeOffAdjustments(employeeId, periodId, adjustments), approvedDays: 0, pendingDays: 0,
  };
  function checkRecord(row: { id: string; periodId: string }, seen: Set<string>): void {
    requireIdentifier(row.id);
    requireIdentifier(row.periodId);
    if (row.periodId !== periodId) timeOffError("CROSS_PERIOD_INPUT", "Time Off transactions must belong to the selected period.");
    if (seen.has(row.id)) timeOffError("DUPLICATE_INPUT", "Duplicate Time Off transaction supplied.");
    seen.add(row.id);
  }
  const requestIds = new Set<string>();
  for (const row of requests) {
    checkRecord(row, requestIds);
    requireInteger(row.totalDays, 1);
    switch (row.status) {
      case "PENDING": totals.pendingDays = requireInteger(totals.pendingDays + row.totalDays); break;
      case "APPROVED": totals.approvedDays = requireInteger(totals.approvedDays + row.totalDays); break;
      case "REJECTED": case "CANCELLED": break;
      default: timeOffError("INVALID_STATUS", "Time Off request status is invalid.");
    }
  }
  return totals;
}

/** Aggregate callers must scope/deduplicate before calling; unified engine uses records. */
export function calculateLeaveBalance(input: TimeOffBalanceTotals & {
  regularAccruedDays: number; annualEntitlementDays: number; isEligible: boolean; isCurrentPeriod: boolean;
}): TimeOffBalanceResult {
  requireInteger(input.annualEntitlementDays, 1);
  if (input.annualEntitlementDays > TIME_OFF_POLICY.maximumEffectiveAnnualEntitlementDays) {
    timeOffError("INVALID_POLICY", "Annual entitlement exceeds the supported Time Off cap.");
  }
  requireInteger(input.regularAccruedDays);
  requireInteger(input.grossGrantDays);
  requireInteger(input.reversedGrantDays);
  requireInteger(input.netGrantDays);
  requireInteger(input.grossDeductionDays);
  requireInteger(input.reversedDeductionDays);
  requireInteger(input.netDeductionDays);
  requireInteger(input.adjustmentCount);
  requireInteger(input.reversalCount);
  if (input.reversedGrantDays > input.grossGrantDays || input.reversedDeductionDays > input.grossDeductionDays
    || input.netGrantDays !== input.grossGrantDays - input.reversedGrantDays
    || input.netDeductionDays !== input.grossDeductionDays - input.reversedDeductionDays
    || input.reversalCount > input.adjustmentCount) {
    timeOffError("INVALID_ADJUSTMENT_TOTALS", "Time Off adjustment aggregates are inconsistent.");
  }
  requireInteger(input.approvedDays);
  requireInteger(input.pendingDays);
  if (typeof input.isEligible !== "boolean" || typeof input.isCurrentPeriod !== "boolean") {
    timeOffError("INVALID_INPUT", "Eligibility and period state must be explicit booleans.");
  }
  if (input.regularAccruedDays > input.annualEntitlementDays) timeOffError("INVALID_NUMBER", "Regular accrual exceeds annual entitlement.");
  // Cap before subtraction. Avoid overflowing an intermediate positive sum.
  const effectiveGrantDays = Math.min(input.netGrantDays, input.annualEntitlementDays - input.regularAccruedDays);
  const effectiveEntitlementDays = input.regularAccruedDays + effectiveGrantDays;
  const deductions = requireInteger(requireInteger(input.netDeductionDays + input.approvedDays) + input.pendingDays);
  const rawAvailableDays = effectiveEntitlementDays - deductions;
  return {
    grossGrantDays: input.grossGrantDays, reversedGrantDays: input.reversedGrantDays, netGrantDays: input.netGrantDays,
    grossDeductionDays: input.grossDeductionDays, reversedDeductionDays: input.reversedDeductionDays, netDeductionDays: input.netDeductionDays,
    adjustmentCount: input.adjustmentCount, reversalCount: input.reversalCount,
    approvedDays: input.approvedDays, pendingDays: input.pendingDays,
    effectiveGrantDays, effectiveEntitlementDays, rawAvailableDays,
    availableDays: input.isEligible && input.isCurrentPeriod ? Math.max(0, rawAvailableDays) : 0,
    integrityIssues: rawAvailableDays < 0 ? ["NEGATIVE_RAW_BALANCE"] : [],
  };
}
