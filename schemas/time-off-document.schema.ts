import { z } from "zod";
import { calendarDate } from "@/lib/time-off/calendar";
export const LEAVE_TEMPLATE = "leave-letter-v1" as const;
const date = z.string().refine(v => { try { calendarDate(v); return true; } catch { return false; } });
const instant = z.iso.datetime();
const identity = z.object({ id: z.uuid(), name: z.string().min(1).max(500), position: z.string().max(500).nullable() }).strict();
const common = {
  schemaVersion: z.literal(1), templateVersion: z.literal(LEAVE_TEMPLATE),
  company: z.object({ name: z.string().min(1).max(200) }).strict(),
  employee: identity.extend({ employeeNumber: z.string().max(200).nullable() }),
  request: z.object({ id: z.uuid(), requestNumber: z.string().min(1).max(64), periodId: z.uuid(),
    leaveType: z.literal("ANNUAL_LEAVE"), totalDays: z.number().int().min(1).max(12),
    reason: z.string().min(1).max(2000).refine(v => v.trim().length > 0), leaveDates: z.array(date).min(1).max(12),
    submittedAt: instant, submittedBy: identity, periodStart: date, periodEnd: date, policyVersion: z.string().min(1).max(50),
  }).strict(),
  generation: z.object({ actor: identity, at: instant }).strict(),
  provenance: z.object({ identity: z.enum(["SUBMISSION", "RECOVERY"]), identityCapturedAt: instant,
    submissionMode: z.enum(["USER", "ADMIN_ON_BEHALF", "UNKNOWN"]),
    approvalIdentity: z.enum(["APPROVAL", "RECOVERY"]).nullable(), recovered: z.boolean(),
  }).strict(),
};
export const timeOffDocumentSnapshotSchema = z.discriminatedUnion("type", [
  z.object({ ...common, type: z.literal("DRAFT"), approval: z.null() }).strict(),
  z.object({ ...common, type: z.literal("FINAL"), approval: z.object({ reviewer: identity, approvedAt: instant }).strict() }).strict(),
]).superRefine((s, ctx) => {
  const dates = s.request.leaveDates;
  if (dates.length !== s.request.totalDays || new Set(dates).size !== dates.length || dates.some((d, i) => d < s.request.periodStart || d > s.request.periodEnd || (i > 0 && d <= dates[i - 1]))) ctx.addIssue({ code: "custom", message: "Invalid snapshot dates." });
  if (s.type === "DRAFT" ? s.provenance.approvalIdentity !== null : s.provenance.approvalIdentity === null) ctx.addIssue({ code: "custom", message: "Invalid approval provenance." });
  if ((!s.provenance.recovered && (s.provenance.identity === "RECOVERY" || s.provenance.approvalIdentity === "RECOVERY" || s.provenance.submissionMode === "UNKNOWN"))
    || Date.parse(s.generation.at) < Date.parse(s.request.submittedAt)
    || (s.type === "FINAL" && (Date.parse(s.approval.approvedAt) < Date.parse(s.request.submittedAt) || Date.parse(s.generation.at) < Date.parse(s.approval.approvedAt)))) ctx.addIssue({ code: "custom", message: "Invalid document chronology or provenance." });
});
export type TimeOffDocumentSnapshot = z.infer<typeof timeOffDocumentSnapshotSchema>;
export const timeOffDocumentQuerySchema = z.object({ type: z.enum(["DRAFT", "FINAL"]), version: z.coerce.number().int().min(1).max(1000).default(1), disposition: z.enum(["inline", "attachment"]).default("attachment") }).strict();
export const timeOffDocumentRecoverySchema = z.object({ type: z.enum(["DRAFT", "FINAL"]), version: z.number().int().min(1), acknowledged: z.literal(true) }).strict();
