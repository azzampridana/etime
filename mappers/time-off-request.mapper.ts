import type { UserTimeOffRequest } from "@/repositories/time-off.repository";
import { calendarDateFromDatabase } from "@/lib/time-off/calendar";

export function toUserTimeOffRequest(row: UserTimeOffRequest) {
  return { id: row.id, requestNumber: row.requestNumber, leaveType: row.leaveType, totalDays: row.totalDays,
    reason: row.reason, status: row.status, version: row.version, dates: row.dates.map(d => calendarDateFromDatabase(d.leaveDate)),
    submittedAt: row.submittedAt.toISOString(), reviewedAt: row.reviewedAt?.toISOString() ?? null,
    rejectionReason: row.rejectionReason, cancelledAt: row.cancelledAt?.toISOString() ?? null, cancellationReason: row.cancellationReason };
}
export type UserTimeOffRequestDto = ReturnType<typeof toUserTimeOffRequest>;
