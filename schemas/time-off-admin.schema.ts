import { z } from "zod";

export const timeOffEmployeeId = z.uuid();
export const timeOffListSchema = z.object({
  search: z.string().trim().max(100).default(""),
  status: z.enum(["ACTIVE", "INACTIVE", "ALL"]).default("ACTIVE"),
  eligibility: z.enum(["ALL", "ELIGIBLE", "WAITING_PERIOD", "EMPLOYMENT_NOT_STARTED", "JOIN_DATE_REQUIRED", "BALANCE_ISSUE"]).default("ALL"),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().pipe(z.union([z.literal(15), z.literal(30), z.literal(50)])).default(15),
});
export type TimeOffListInput = z.infer<typeof timeOffListSchema>;
export const timeOffAdjustmentSchema = z.object({
  kind: z.enum(["GRANT", "DEDUCTION", "REVERSAL"]),
  days: z.number().int().min(1).max(12),
  reason: z.string().trim().min(1).max(2000),
  originalId: z.uuid().optional(),
}).strict().superRefine((value, ctx) => {
  if ((value.kind === "REVERSAL") !== Boolean(value.originalId)) ctx.addIssue({ code: "custom", message: "Only reversals require an original adjustment." });
});
export const timeOffCommitSchema = timeOffAdjustmentSchema.safeExtend({ expectedState: z.string().regex(/^[a-f0-9]{64}$/) });
export type TimeOffAdjustmentCommand = z.infer<typeof timeOffAdjustmentSchema>;
