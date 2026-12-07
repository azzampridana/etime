import "server-only";
import type { DatabaseTransaction } from "@/lib/db/transaction";
import type { TimeOffDocument } from "@/generated/prisma/client";
import { timeOffDocumentSnapshotSchema, LEAVE_TEMPLATE, type TimeOffDocumentSnapshot } from "@/schemas/time-off-document.schema";
import { calendarDateFromDatabase } from "@/lib/time-off/calendar";
import { fail } from "@/services/time-off-context";
import * as repository from "@/repositories/time-off.repository";

type Source = repository.TimeOffDocumentSource;
export function parseLeaveSnapshot(value: unknown): TimeOffDocumentSnapshot {
  const result = timeOffDocumentSnapshotSchema.safeParse(value);
  if (!result.success) fail("TIME_OFF_DOCUMENT_INVALID", "Document snapshot or template is unsupported or inconsistent. Administrator review is required.");
  return result.data;
}
export function validateSavedLeaveDocument(document: TimeOffDocument, row: Source) {
  if (document.version !== 1 || document.templateVersion !== LEAVE_TEMPLATE) fail("TIME_OFF_DOCUMENT_INVALID", "Unsupported document/template version.");
  const s = parseLeaveSnapshot(document.snapshot), r = s.request;
  if (s.type !== document.type || s.templateVersion !== document.templateVersion || s.generation.actor.id !== document.generatedById || s.generation.at !== document.generatedAt.toISOString() || document.requestId !== row.id || r.id !== row.id || s.employee.id !== row.employeeId || row.period.employeeId !== row.employeeId || r.periodId !== row.periodId || r.policyVersion !== row.period.policyVersion || r.requestNumber !== row.requestNumber || r.leaveType !== row.leaveType || r.totalDays !== row.totalDays || r.reason !== row.reason || r.submittedBy.id !== row.submittedById || r.submittedAt !== row.submittedAt.toISOString() || r.periodStart !== calendarDateFromDatabase(row.period.periodStart) || r.periodEnd !== calendarDateFromDatabase(row.period.periodEnd) || JSON.stringify(r.leaveDates) !== JSON.stringify(row.dates.map(d => calendarDateFromDatabase(d.leaveDate)))) fail("TIME_OFF_DOCUMENT_INVALID", "Saved document does not match its original request. Administrator review is required.");
  if (s.type === "FINAL" && (s.approval.reviewer.id !== row.reviewedById || s.approval.approvedAt !== row.reviewedAt?.toISOString())) fail("TIME_OFF_DOCUMENT_INVALID", "Original approval evidence does not match this document.");
  return s;
}
async function actorIdentity(id: string, tx: DatabaseTransaction) {
  const actor = await repository.findTimeOffDocumentActor(id, tx);
  if (!actor) fail("TIME_OFF_DOCUMENT_INVALID", "Document actor is unavailable.");
  return actor;
}
async function saveSnapshot(snapshot: TimeOffDocumentSnapshot, tx: DatabaseTransaction) {
  const s = parseLeaveSnapshot(snapshot);
  return repository.createTimeOffDocument({ requestId: s.request.id, type: s.type, version: 1, templateVersion: LEAVE_TEMPLATE,
    snapshot: s, generatedById: s.generation.actor.id, generatedAt: new Date(s.generation.at) }, tx);
}
export async function hasRecordedLeaveApproval(row: Source, tx: DatabaseTransaction) {
  if (!row.reviewedById || !row.reviewedAt || row.reviewedAt < row.submittedAt) return false;
  if (row.status === "APPROVED") return true;
  if (row.status !== "CANCELLED" || !row.cancelledAt || row.cancelledAt < row.reviewedAt) return false;
  const audit = await repository.findTimeOffApprovalAudit(row.id, tx), m = audit?.metadata;
  return Boolean(audit && audit.actorId === row.reviewedById && m && typeof m === "object" && !Array.isArray(m)
    && m.toStatus === "APPROVED" && m.requestNumber === row.requestNumber && m.employeeId === row.employeeId
    && m.periodId === row.periodId && m.totalDays === row.totalDays && typeof m.newVersion === "number" && m.newVersion < row.version);
}
/** Requires caller's existing User -> Employee locks. Persists JSON only. */
export async function createDraftLeaveSnapshot(requestId: string, actorId: string, now: Date, mode: "USER" | "ADMIN_ON_BEHALF" | "UNKNOWN", recovered: boolean, tx: DatabaseTransaction) {
  const row = await repository.findTimeOffDocumentSource(requestId, tx);
  if (!row || row.period.employeeId !== row.employeeId) fail("TIME_OFF_DOCUMENT_INVALID", "Request source is unavailable or inconsistent.");
  const actor = await actorIdentity(actorId, tx);
  const s = parseLeaveSnapshot({ schemaVersion: 1, templateVersion: LEAVE_TEMPLATE, type: "DRAFT", company: { name: "Enneaphos Group" },
    employee: { id: row.employee.id, name: row.employee.fullName, position: row.employee.jobTitle, employeeNumber: row.employee.employeeNumber },
    request: { id: row.id, requestNumber: row.requestNumber, periodId: row.periodId, leaveType: row.leaveType, totalDays: row.totalDays, reason: row.reason,
      leaveDates: row.dates.map(d => calendarDateFromDatabase(d.leaveDate)), submittedAt: row.submittedAt.toISOString(), submittedBy: row.submittedBy,
      periodStart: calendarDateFromDatabase(row.period.periodStart), periodEnd: calendarDateFromDatabase(row.period.periodEnd), policyVersion: row.period.policyVersion },
    generation: { actor, at: now.toISOString() }, provenance: { identity: recovered ? "RECOVERY" : "SUBMISSION", identityCapturedAt: now.toISOString(), submissionMode: mode, approvalIdentity: null, recovered }, approval: null });
  return saveSnapshot(s, tx);
}
/** Approval caller invokes after its conditional update; failure rolls everything back. */
export async function createFinalLeaveSnapshot(requestId: string, actorId: string, now: Date, recovered: boolean, tx: DatabaseTransaction) {
  const row = await repository.findTimeOffDocumentSource(requestId, tx);
  if (!row || !row.reviewedBy || !row.reviewedAt || (!recovered && row.status !== "APPROVED") || !(await hasRecordedLeaveApproval(row, tx))) fail("TIME_OFF_DOCUMENT_INVALID", "Reliable original approval evidence is required. Cancelled recovery also requires a matching persisted approval audit.");
  const draft = await repository.findTimeOffDocument(requestId, "DRAFT", 1, tx);
  if (!draft) fail("TIME_OFF_DOCUMENT_INVALID", "Draft snapshot is missing. Use explicit ADMIN document recovery before approval or Final recovery.");
  const original = validateSavedLeaveDocument(draft, row);
  if (original.type !== "DRAFT") fail("TIME_OFF_DOCUMENT_INVALID", "A valid Draft snapshot is required.");
  const s = parseLeaveSnapshot({ ...original, type: "FINAL", approval: { reviewer: row.reviewedBy, approvedAt: row.reviewedAt.toISOString() },
    generation: { actor: await actorIdentity(actorId, tx), at: now.toISOString() },
    provenance: { ...original.provenance, approvalIdentity: recovered ? "RECOVERY" : "APPROVAL", recovered: recovered || original.provenance.recovered } });
  return saveSnapshot(s, tx);
}
