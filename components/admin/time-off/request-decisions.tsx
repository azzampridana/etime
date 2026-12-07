"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useConfirmDialog } from "@/components/shared/confirm-dialog";
import { useNotification } from "@/components/shared/notification-provider";
import { timeOffDecisionSchema } from "@/schemas/time-off-review.schema";

type Props = { id: string; version: number; status: string; approvalIssue: string | null; cancellationIssue: string | null };
export function RequestDecisions({ id, version, status, approvalIssue, cancellationIssue }: Props) {
  const confirmation = useConfirmDialog(), notify = useNotification(), router = useRouter(), busy = useRef(false);
  const [reason, setReason] = useState(""), [acknowledged, setAcknowledged] = useState(false), [error, setError] = useState(""), [blocked, setBlocked] = useState(false), [pending, setPending] = useState(false), [saved, setSaved] = useState(false);
  if (status !== "PENDING" && status !== "APPROVED") return null;
  function review(action: "APPROVE" | "REJECT" | "CANCEL") {
    if (busy.current || blocked || confirmation.isOpen()) return;
    const parsed = timeOffDecisionSchema.safeParse(action === "APPROVE" ? { action, version, acknowledged } : { action, version, reason });
    if (!parsed.success) { setError(action === "APPROVE" ? "Confirm the manual review acknowledgment first." : "A trimmed reason is required (maximum 2,000 characters)."); return; }
    setError("");
    confirmation.request({ title: `${action === "APPROVE" ? "Approve" : action === "REJECT" ? "Reject" : "Cancel"} this request?`,
      description: action === "APPROVE" ? "Confirm all requested dates, holidays and operational requirements have been reviewed. This converts the existing reservation without deducting it again." : "The entire request will be released in its original period. Dates and existing review metadata remain recorded. This cannot be undone through this workflow.",
      variant: action === "APPROVE" ? "neutral" : "warning", confirmLabel: action === "APPROVE" ? "Approve request" : action === "REJECT" ? "Reject request" : "Cancel request", cancelLabel: "Go back",
      onConfirm: async () => {
        if (busy.current) return false;
        busy.current = true; setPending(true);
        try {
          const response = await fetch(`/api/admin/time-off/requests/${id}/decision`, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
          const body: unknown = await response.json();
          if (!response.ok) {
            setError(typeof body === "object" && body !== null && "message" in body && typeof body.message === "string" ? body.message : "Request could not be confirmed. Reload before retrying.");
            setBlocked(![400, 422].includes(response.status)); return false;
          }
          if (typeof body !== "object" || body === null || !("success" in body) || body.success !== true) throw new Error("Unconfirmed outcome");
        } catch { setError("Outcome unknown. Reload and inspect the request before retrying."); setBlocked(true); return false; }
        finally { busy.current = false; setPending(false); }
        setSaved(true); setBlocked(true);
        notify("success", "Decision saved. Reloading authoritative request details.");
        try { router.refresh(); } catch { setError("Decision saved. Reload to view the latest request."); }
        return true;
      } });
  }
  return <section className="space-y-4 rounded-xl border bg-card p-4"><h2 className="font-semibold">Review request</h2>
    {saved ? <p role="status" className="text-sm">Decision saved. Reload if the displayed status has not refreshed.</p> : <>
      {status === "PENDING" && <><p className="text-sm text-muted-foreground">These days are already reserved. Approval does not deduct them a second time.</p><label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 size-4" checked={acknowledged} disabled={pending || blocked || confirmation.isOpen()} onChange={e => setAcknowledged(e.target.checked)} />I have reviewed all requested dates, holidays and operational requirements. This is a manual review, not automatic holiday validation.</label>{approvalIssue && <p className="text-sm text-muted-foreground">Approval unavailable: {approvalIssue}</p>}</>}
      {status === "APPROVED" && cancellationIssue && <p className="text-sm text-muted-foreground">Cancellation unavailable: {cancellationIssue}</p>}
      {(status === "PENDING" || !cancellationIssue) && <label className="block space-y-1 text-sm">Reason for rejection or cancellation (required)<Textarea value={reason} maxLength={2000} disabled={pending || blocked || confirmation.isOpen()} onChange={e => setReason(e.target.value)} /></label>}
      <div className="flex flex-wrap gap-2">
        {status === "PENDING" && <><Button className="min-h-11" disabled={pending || blocked || !acknowledged || Boolean(approvalIssue)} onClick={() => review("APPROVE")}>Approve</Button><Button variant="destructive" className="min-h-11" disabled={pending || blocked} onClick={() => review("REJECT")}>Reject</Button></>}
        {(status === "PENDING" || !cancellationIssue) && <Button variant="outline" className="min-h-11" disabled={pending || blocked} onClick={() => review("CANCEL")}>Cancel request</Button>}
      </div></>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {blocked && <Button variant="outline" onClick={() => window.location.reload()}>Reload request</Button>}
    {confirmation.dialog(error, blocked)}
  </section>;
}
