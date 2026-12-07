import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { DatabaseTransaction } from "@/lib/db/transaction";
import type { createTimeOffRequestSchema } from "@/schemas/time-off-request.schema";
import { calculateTimeOffBalance } from "@/lib/time-off/engine";
import { createAuditRecord } from "@/repositories/audit.repository";
import * as repository from "@/repositories/time-off.repository";
import { load, fail, dateValue, snapshotInput, persistDerivedPeriod } from "@/services/time-off-context";
import { toUserTimeOffRequest } from "@/mappers/time-off-request.mapper";
import { createDraftLeaveSnapshot } from "@/services/time-off-document-context";

/** Caller holds the authorized User actor lock, then the authoritative Employee lock. */
export async function createLockedTimeOffRequest(employee: repository.TimeOffEmployeeRecord, command: z.infer<typeof createTimeOffRequestSchema>, actorId: string, now: Date, today: string, submissionMode: "USER" | "ADMIN_ON_BEHALF", tx: DatabaseTransaction) {
    const current = await load(employee, today, tx);
    if (!current.result.canRequest) fail("TIME_OFF_INVALID", "A new request requires active employment, eligibility and a healthy available balance.");
    const period = current.result.period;
    if (!period) fail("TIME_OFF_INVALID", "Current anniversary period is unavailable.");
    const dates = [...command.dates].sort(), totalDays = dates.length;
    if (dates.some(d => d < today || d < period.periodStart || d > period.periodEnd)) fail("TIME_OFF_INVALID", "Dates must be today or later within the current anniversary period (Asia/Jakarta).");
    if (totalDays > current.result.balance.availableDays) fail("TIME_OFF_INVALID", "Not enough currently available leave. Future accrual cannot fund this request.");
    if (await repository.findActiveTimeOffDateConflict(employee.id, dates.map(dateValue), tx)) fail("TIME_OFF_CONFLICT", "A selected date already belongs to a Pending or Approved request. Reload your history.");
    const input = snapshotInput(current), id = randomUUID(), requestNumber = `TO-${today.slice(0, 4)}-${id.toUpperCase()}`;
    const projected = calculateTimeOffBalance({ ...input, requests: [...input.requests, { id, periodId: input.periodSnapshot.id, status: "PENDING", totalDays }] });
    if (projected.balance.integrityIssues.length) fail("TIME_OFF_INVALID", "This request would exceed the available balance.");
    await persistDerivedPeriod(current, input, tx);
    const row = await repository.createTimeOffRequest({ id, employeeId: employee.id, periodId: input.periodSnapshot.id,
      requestNumber, leaveType: "ANNUAL_LEAVE", totalDays, reason: command.reason, status: "PENDING", submittedById: actorId, submittedAt: now,
      dates: { create: dates.map(d => ({ leaveDate: dateValue(d) })) } }, tx);
    const document = await createDraftLeaveSnapshot(id, actorId, now, submissionMode, false, tx);
    await createAuditRecord({ actorId: actorId, action: "TIME_OFF_REQUEST_SUBMITTED", entityType: "TimeOffRequest", entityId: id,
      metadata: { employeeId: employee.id, periodId: input.periodSnapshot.id, requestNumber, fromStatus: null, toStatus: "PENDING", totalDays, dates,
        beforeBalance: current.result.balance.rawAvailableDays, afterBalance: projected.balance.rawAvailableDays, evaluationDate: today, submissionMode, reason: command.reason, previousVersion: null, newVersion: row.version, document } }, tx);
    return { request: toUserTimeOffRequest(row), availableDays: projected.balance.availableDays };
}
