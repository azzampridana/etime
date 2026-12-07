import type { TIME_OFF_POLICY } from "@/lib/time-off/policy";

/** Canonical YYYY-MM-DD; every public calendar boundary validates at runtime. */
export type CalendarDate = string;
export type TimeOffPolicySnapshot = {
  policyVersion: string;
  monthlyAccrualDays: number;
  annualEntitlementDays: number;
  waitingPeriodMonths: number;
};
export type TimeOffPeriodSnapshot = TimeOffPolicySnapshot & {
  id: string;
  employeeId: string;
  periodStart: CalendarDate;
  periodEnd: CalendarDate;
  startDateSnapshot: CalendarDate;
  eligibilityDate: CalendarDate;
};
export type LeavePeriod = {
  periodNumber: number;
  periodStart: CalendarDate;
  periodEnd: CalendarDate;
  nextPeriodStart: CalendarDate;
};
export type LeavePeriodStatus = "UPCOMING" | "ACTIVE" | "EXPIRED";
export type EligibilityReason = "ELIGIBLE" | "JOIN_DATE_REQUIRED" | "EMPLOYMENT_NOT_STARTED" | "WAITING_PERIOD";
export type EligibilityResult = {
  eligibilityDate: CalendarDate | null;
  isEligible: boolean;
  reason: EligibilityReason;
};
export type AccrualScheduleEntry = {
  monthNumber: number;
  accrualDate: CalendarDate;
  accruedDays: number;
  isAccrued: boolean;
};
export type AccrualResult = {
  accruedDays: number;
  annualEntitlementDays: number;
  accruedMonthCount: number;
  remainingRegularAccrualDays: number;
  lastAccrualDate: CalendarDate | null;
  nextAccrualDate: CalendarDate | null;
  isFullyAccrued: boolean;
  schedule: AccrualScheduleEntry[];
};
export type RequestBalanceInput = {
  id: string;
  periodId: string;
  status: TimeOffRequestStatus;
  totalDays: number;
};
export type TimeOffAdjustmentType = "GRANT" | "DEDUCTION" | "REVERSAL";
export type AdjustmentBalanceInput = {
  id: string;
  employeeId: string;
  periodId: string;
  /** GRANT positive, DEDUCTION negative, REVERSAL opposite to its original. */
  adjustmentDays: number;
} & (
  | { adjustmentType: Exclude<TimeOffAdjustmentType, "REVERSAL">; reversalOfId: null }
  | { adjustmentType: "REVERSAL"; reversalOfId: string }
);
export type TimeOffAdjustmentTotals = {
  grossGrantDays: number;
  reversedGrantDays: number;
  netGrantDays: number;
  /** All deduction aggregates are positive magnitudes. */
  grossDeductionDays: number;
  reversedDeductionDays: number;
  netDeductionDays: number;
  /** All records, including reversals. */
  adjustmentCount: number;
  reversalCount: number;
};
export type TimeOffBalanceTotals = TimeOffAdjustmentTotals & {
  approvedDays: number;
  pendingDays: number;
};
export type TimeOffIntegrityIssue = "NEGATIVE_RAW_BALANCE";
export type TimeOffBlockReason = Exclude<EligibilityReason, "ELIGIBLE">
  | "EMPLOYEE_INACTIVE" | "NO_ACTIVE_PERIOD" | "NO_AVAILABLE_BALANCE" | "BALANCE_INTEGRITY";
export type TimeOffBalanceResult = TimeOffBalanceTotals & {
  effectiveEntitlementDays: number;
  effectiveGrantDays: number;
  rawAvailableDays: number;
  availableDays: number;
  integrityIssues: TimeOffIntegrityIssue[];
};
export type TimeOffEngineInput = {
  employeeId: string;
  joinDate: CalendarDate | null;
  evaluationDate: CalendarDate;
  isEmployeeActive: boolean;
} & (
  | { mode: "DERIVED" }
  | {
      mode: "SNAPSHOT";
      periodSnapshot: TimeOffPeriodSnapshot;
      requests: readonly RequestBalanceInput[];
      adjustments: readonly AdjustmentBalanceInput[];
    }
);
export type TimeOffEngineResult = {
  evaluationDate: CalendarDate;
  /** Authoritative anchor: snapshot start date in SNAPSHOT mode. */
  joinDate: CalendarDate | null;
  policyVersion: string;
  eligibility: EligibilityResult;
  period: LeavePeriod | null;
  periodStatus: LeavePeriodStatus | null;
  accrual: AccrualResult;
  balance: TimeOffBalanceResult;
  expiration: {
    expirationDate: CalendarDate;
    nextPeriodStart: CalendarDate;
    daysUntilExpiration: number;
    isExpired: boolean;
    unreservedRemainingDays: number;
    potentialExpiredDays: number | null;
    finalExpiredDays: number | null;
    hasUnresolvedPending: boolean;
  } | null;
  canRequest: boolean;
  requestBlockReasons: TimeOffBlockReason[];
};

// Domain contracts deliberately do not require a regenerated Prisma Client.
export type TimeOffLeaveType = typeof TIME_OFF_POLICY.leaveType;
export type TimeOffRequestStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type TimeOffDocumentType = "DRAFT" | "FINAL";

// Runtime-validated immutable document contract.
export type TimeOffDocumentSnapshotV1 = import("@/schemas/time-off-document.schema").TimeOffDocumentSnapshot;
export type TimeOffDocumentIdentity = TimeOffDocumentSnapshotV1["generation"]["actor"];
