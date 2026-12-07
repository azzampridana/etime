import type { AdminTimeOffRequest } from "@/repositories/time-off.repository";
import { toUserTimeOffRequest } from "@/mappers/time-off-request.mapper";
import { calendarDateFromDatabase } from "@/lib/time-off/calendar";
export function toAdminTimeOffRequest(row: AdminTimeOffRequest) {
  return { ...toUserTimeOffRequest(row), employee: { ...row.employee, joinDate: row.employee.joinDate ? calendarDateFromDatabase(row.employee.joinDate) : null },
    period: { id: row.period.id, start: calendarDateFromDatabase(row.period.periodStart), end: calendarDateFromDatabase(row.period.periodEnd), eligibilityDate: calendarDateFromDatabase(row.period.eligibilityDate) },
    submittedBy: row.submittedBy.name, reviewedBy: row.reviewedBy?.name ?? null, cancelledBy: row.cancelledBy?.name ?? null };
}
