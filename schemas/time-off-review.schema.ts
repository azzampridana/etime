import { z } from "zod";
import { calendarDate } from "@/lib/time-off/calendar";
import { createTimeOffRequestSchema } from "@/schemas/time-off-request.schema";

const date = z.string().refine(value => { try { calendarDate(value); return true; } catch { return false; } }, "Use a valid calendar date.");
export const timeOffReviewListSchema = z.object({
  search: z.string().trim().max(100).default(""),
  status: z.enum(["ALL", "PENDING", "APPROVED", "REJECTED", "CANCELLED"]).default("PENDING"),
  employeeId: z.union([z.uuid(), z.literal("")]).default(""),
  from: z.union([date, z.literal("")]).default(""), to: z.union([date, z.literal("")]).default(""),
  page: z.coerce.number().int().min(1).max(100000).default(1),
}).refine(v => !v.from || !v.to || v.from <= v.to, "Submission date range is invalid.");
export type TimeOffReviewListInput = z.infer<typeof timeOffReviewListSchema>;
export const timeOffOnBehalfSchema = createTimeOffRequestSchema.safeExtend({ employeeId: z.uuid() });
const version = z.number().int().min(1);
const reason = z.string().trim().min(1).max(2000);
export const timeOffDecisionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("APPROVE"), version, acknowledged: z.literal(true) }).strict(),
  z.object({ action: z.literal("REJECT"), version, reason }).strict(),
  z.object({ action: z.literal("CANCEL"), version, reason }).strict(),
]);
