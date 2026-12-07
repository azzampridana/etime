import { z } from "zod";
import { calendarDate } from "@/lib/time-off/calendar";

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  try { calendarDate(value); return true; } catch { return false; }
}, "Select a valid calendar date.");
export const createTimeOffRequestSchema = z.object({
  days: z.number().int().min(1).max(12),
  dates: z.array(dateOnly).min(1).max(12),
  reason: z.string().trim().min(1).max(2000),
}).strict().superRefine((value, ctx) => {
  if (value.days !== value.dates.length) ctx.addIssue({ code: "custom", message: "Quantity must match selected dates." });
  if (new Set(value.dates).size !== value.dates.length) ctx.addIssue({ code: "custom", message: "Select distinct dates." });
});
export const cancelTimeOffRequestSchema = z.object({ version: z.number().int().min(1), reason: z.string().trim().min(1).max(2000) }).strict();
export const timeOffRequestId = z.uuid();
export const timeOffHistorySchema = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1),
  status: z.enum(["ALL", "PENDING", "APPROVED", "REJECTED", "CANCELLED"]).default("ALL") });
