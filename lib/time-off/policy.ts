import { ADMIN_REFERENCE_TIMEZONE } from "@/lib/date-time/constants";

// Versioned application policy; period rows freeze the numeric inputs.
// Version 1.0 finalized before any Time Off migration/records; no silent version fallback.
export const TIME_OFF_POLICY = {
  version: "1.0",
  leaveType: "ANNUAL_LEAVE",
  businessTimezone: ADMIN_REFERENCE_TIMEZONE,
  monthlyAccrualDays: 1,
  annualEntitlementDays: 12,
  waitingPeriodMonths: 3,
  accrueOnStartDate: true,
  periodType: "EMPLOYMENT_ANNIVERSARY",
  anniversaryOverflow: "CLAMP_TO_MONTH_END",
  carryForward: false,
  allowHalfDay: false,
  allowPastDates: false,
  allowFutureAccrual: false,
  allowCrossPeriodRequest: false,
  reservePendingRequests: true,
  maximumEffectiveAnnualEntitlementDays: 12,
  requestPeriod: "ACTIVE_ONLY",
  allowApprovalWithPastDates: false,
  allowApprovedCancellationWithPastDates: false,
  lockJoinDateAfterHistory: true,
  requireCancellationReason: true,
} as const;
