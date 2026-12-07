import { z } from "zod";

const page = z.coerce.number().int().min(1).max(100000).default(1);
export const timeOffOverviewSchema = z.object({ year: z.coerce.number().int().min(1000).max(9998).optional() });
export const timeOffHistorySchema = z.object({
  search: z.string().trim().max(100).default(""),
  status: z.enum(["ALL", "ACTIVE", "INACTIVE", "RESIGNED", "TERMINATED"]).default("ALL"),
  records: z.enum(["ALL", "RECORDED", "NOT_RECORDED"]).default("RECORDED"),
  page,
});
export const timeOffPeriodListSchema = z.object({ page });
export const timeOffPeriodDetailSchema = z.object({ requestPage: page, adjustmentPage: page });
export type TimeOffHistoryInput = z.infer<typeof timeOffHistorySchema>;
