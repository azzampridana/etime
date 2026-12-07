import "server-only";
import { requireAdmin } from "@/lib/authorization/require-user";
import { requireTimeOffUser } from "@/lib/time-off/user-access";
import { timeOffRequestId } from "@/schemas/time-off-request.schema";
import { timeOffDocumentQuerySchema, timeOffDocumentRecoverySchema, LEAVE_TEMPLATE } from "@/schemas/time-off-document.schema";
import { fail } from "@/services/time-off-context";
import { createDraftLeaveSnapshot, createFinalLeaveSnapshot, validateSavedLeaveDocument, hasRecordedLeaveApproval } from "@/services/time-off-document-context";
import { lockEmployeeAdminActor } from "@/services/employee.service";
import { lockEmployeeRecord } from "@/repositories/employee.repository";
import { createAuditRecord } from "@/repositories/audit.repository";
import * as repository from "@/repositories/time-off.repository";
import { renderLeaveLetterPdf } from "@/lib/time-off/pdf";
import type { DatabaseTransaction } from "@/lib/db/transaction";

type Audience = "ADMIN" | "USER";
async function identity(audience: Audience) { return audience === "ADMIN" ? requireAdmin() : requireTimeOffUser(); }
async function source(id: string, userId: string, audience: Audience, tx: DatabaseTransaction) {
  const row = await repository.findTimeOffDocumentSource(id, tx, audience === "USER" ? userId : undefined);
  if (!row) fail("TIME_OFF_NOT_FOUND", "Request or document not found.");
  return row;
}
function allowedFinal(status: string) { return status === "APPROVED" || status === "CANCELLED"; }
export async function getLeaveDocuments(rawId: unknown, audience: Audience) {
  const actor = await identity(audience), id = timeOffRequestId.parse(rawId);
  return repository.timeOffRead(async tx => {
    const row = await source(id, actor.id, audience, tx), docs = await repository.listTimeOffDocuments(id, tx);
    return { id, status: row.status, requestVersion: row.version, reviewedAt: row.reviewedAt?.toISOString() ?? null,
      items: docs.filter(d => d.type !== "FINAL" || allowedFinal(row.status)).map(d => ({ ...d, generatedAt: d.generatedAt.toISOString(), supported: d.version === 1 && d.templateVersion === LEAVE_TEMPLATE })),
      canRecoverDraft: audience === "ADMIN" && !docs.some(d => d.type === "DRAFT"),
      canRecoverFinal: audience === "ADMIN" && docs.some(d => d.type === "DRAFT") && !docs.some(d => d.type === "FINAL") && await hasRecordedLeaveApproval(row, tx) };
  });
}
export async function getLeaveLetterPdf(rawId: unknown, rawQuery: unknown, audience: Audience) {
  const actor = await identity(audience), id = timeOffRequestId.parse(rawId), query = timeOffDocumentQuerySchema.parse(rawQuery);
  const data = await repository.timeOffRead(async tx => {
    const row = await source(id, actor.id, audience, tx);
    if (query.type === "FINAL" && !allowedFinal(row.status)) fail("TIME_OFF_NOT_FOUND", "Final document is unavailable.");
    const document = await repository.findTimeOffDocument(id, query.type, query.version, tx);
    if (!document) fail("TIME_OFF_NOT_FOUND", "Document unavailable. ADMIN may review explicit recovery options.");
    return { row, snapshot: validateSavedLeaveDocument(document, row) };
  });
  const bytes = await renderLeaveLetterPdf(data.snapshot, { status: data.row.status, cancelledAt: data.row.cancelledAt?.toISOString() ?? null,
    cancellationReason: data.row.cancellationReason, rejectionReason: data.row.rejectionReason });
  // Catch a decision/ownership change during rendering; never return knowingly stale approval.
  await identity(audience);
  await repository.timeOffRead(async tx => {
    const current = await source(id, actor.id, audience, tx);
    if (current.version !== data.row.version || current.status !== data.row.status) fail("TIME_OFF_CONFLICT", "Request changed during PDF preparation. Reload before downloading.");
  });
  return { bytes, filename: `leave-letter-${id}-${query.type.toLowerCase()}-v${query.version}.pdf`, disposition: query.disposition };
}
export async function recoverLeaveDocument(rawId: unknown, raw: unknown) {
  const actor = await requireAdmin(), id = timeOffRequestId.parse(rawId), command = timeOffDocumentRecoverySchema.parse(raw);
  return repository.timeOffTransaction(async tx => {
    await lockEmployeeAdminActor(actor.id, tx);
    const preliminary = await repository.findTimeOffDocumentSource(id, tx);
    if (!preliminary) fail("TIME_OFF_NOT_FOUND", "Request not found.");
    await lockEmployeeRecord(preliminary.employeeId, tx);
    const row = await repository.findTimeOffDocumentSource(id, tx);
    if (!row || row.employeeId !== preliminary.employeeId || row.version !== command.version) fail("TIME_OFF_CONFLICT", "Request changed. Reload before recovery.");
    const docs = await repository.listTimeOffDocuments(id, tx);
    if (docs.some(d => d.type === command.type)) fail("TIME_OFF_CONFLICT", "A document of this type already exists; immutable snapshots cannot be replaced.");
    const now = new Date();
    if (command.type === "FINAL" && (!row.reviewedAt || row.reviewedAt > now || !(await hasRecordedLeaveApproval(row, tx)))) fail("TIME_OFF_DOCUMENT_INVALID", "Reliable persisted approval evidence is required. Cancelled recovery requires a matching approval audit; status alone is insufficient.");
    const audit = await repository.findTimeOffSubmissionAudit(id, tx), metadata = audit?.metadata;
    const mode = metadata && typeof metadata === "object" && !Array.isArray(metadata) ? metadata.submissionMode : null;
    const document = command.type === "DRAFT"
      ? await createDraftLeaveSnapshot(id, actor.id, now, mode === "USER" || mode === "ADMIN_ON_BEHALF" ? mode : "UNKNOWN", true, tx)
      : await createFinalLeaveSnapshot(id, actor.id, now, true, tx);
    await createAuditRecord({ actorId: actor.id, action: "TIME_OFF_DOCUMENT_RECOVERED", entityType: "TimeOffDocument", entityId: document.id,
      metadata: { employeeId: row.employeeId, requestId: id, requestNumber: row.requestNumber, ...document, recoveredAt: now.toISOString(), provenance: "EXPLICIT_RECOVERY_CURRENT_PROFILE_LABELS", acknowledged: true } }, tx);
    return document;
  });
}
