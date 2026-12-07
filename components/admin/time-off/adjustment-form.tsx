"use client";
import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirmDialog } from "@/components/shared/confirm-dialog";
import { useNotification } from "@/components/shared/notification-provider";
import type { TimeOffBalanceResult } from "@/types/time-off";
import type { TimeOffAdjustmentCommand } from "@/schemas/time-off-admin.schema";

type Preview = { expectedState: string; before: TimeOffBalanceResult; after: TimeOffBalanceResult };
type Original = { id: string; type: string; days: number; reason: string; reversed: number; remaining: number };
class ApiError extends Error { constructor(message: string, readonly status: number) { super(message); } }
async function request<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok || !data.success) throw new ApiError(typeof data.message === "string" ? data.message : "Request failed. Reload before retrying.", response.status);
  return data.data;
}
export function AdjustmentForm({ employeeId, employeeName, period, available, original }: {
  employeeId: string; employeeName: string; period: string; available: number; original?: Original;
}) {
  const router = useRouter(), confirmation = useConfirmDialog(), busy = useRef(false), notify = useNotification();
  const [open, setOpen] = useState(false), [pending, setPending] = useState(false), [blocked, setBlocked] = useState(false);
  const [kind, setKind] = useState<"GRANT" | "DEDUCTION">("GRANT"), [days, setDays] = useState("1"), [reason, setReason] = useState("");
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [preview, setPreview] = useState<Preview | null>(null);
  const url = `/api/admin/time-off/balances/${employeeId}`;
  function close() { if (!busy.current && !confirmation.isOpen()) { setOpen(false); setPreview(null); } }
  async function previewAdjustment(event: FormEvent) {
    event.preventDefault(); if (busy.current || blocked) return;
    busy.current = true; setPending(true); setError(""); setPreview(null);
    const command: TimeOffAdjustmentCommand = { kind: original ? "REVERSAL" : kind, days: Number(days), reason, ...(original ? { originalId: original.id } : {}) };
    try { setPreview(await request<Preview>(`${url}/preview`, command)); }
    catch (failure) { setError(failure instanceof ApiError ? failure.message : "Preview could not be loaded. No changes submitted."); }
    finally { busy.current = false; setPending(false); }
  }
  function confirm() {
    if (!preview || busy.current || blocked) return;
    const command = { kind: original ? "REVERSAL" : kind, days: Number(days), reason, ...(original ? { originalId: original.id } : {}), expectedState: preview.expectedState };
    confirmation.request({ title: original ? "Confirm reversal" : "Confirm balance adjustment", description: "This creates an immutable, audited ledger entry. The server will recheck the balance before saving.",
      context: <p className="break-words text-sm">{employeeName}: {preview.before.availableDays} → {preview.after.availableDays} available days</p>, variant: "warning", confirmLabel: "Confirm and save", cancelLabel: "Back to preview", onConfirm: async () => {
        if (busy.current || blocked) return false;
        busy.current = true; setPending(true); setError("");
        let saved: { result: { balance: TimeOffBalanceResult } };
        try {
          saved = await request<{ result: { balance: TimeOffBalanceResult } }>(`${url}/adjustments`, command);
        } catch (failure) {
          const known = failure instanceof ApiError;
          setError(known ? failure.message : "Outcome unknown. Reload and inspect balance and history before retrying.");
          // Validation failures are definitive; conflict, auth and unknown outcomes require authoritative reload.
          setBlocked(!known || ![400, 422].includes(failure.status));
          return false;
        } finally { busy.current = false; setPending(false); }
        // A refresh failure must never be presented as a failed committed mutation.
        setNotice(`Adjustment saved. Authoritative available balance: ${saved.result.balance.availableDays} days.`);
        notify("success", `Adjustment saved. Available balance: ${saved.result.balance.availableDays} days.`);
        setOpen(false); setPreview(null); setReason(""); setBlocked(true);
        try { router.refresh(); } catch { setNotice("Adjustment saved. Reload to display authoritative balance and history."); }
        return true;
      } });
  }
  return <div className="space-y-2">
    <Button variant={original ? "outline" : "default"} className="min-h-11" disabled={blocked || pending} onClick={() => { setError(""); setOpen(true); }}>{original ? "Reverse" : "Adjust Balance"}</Button>
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {blocked && <Button variant="outline" className="min-h-11" onClick={() => window.location.reload()}>Reload balance and history</Button>}
    <Dialog.Root open={open} onOpenChange={value => { if (!value) close(); }}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" /><Dialog.Content
      onEscapeKeyDown={e => { e.preventDefault(); close(); }} onPointerDownOutside={e => { e.preventDefault(); close(); }}
      className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto rounded-xl border bg-popover p-5 text-popover-foreground shadow-lg">
      <div className="flex items-start justify-between gap-3"><Dialog.Title className="font-semibold">{original ? "Reverse adjustment" : "Adjust Balance"}</Dialog.Title><Button variant="ghost" size="icon" aria-label="Close" disabled={pending} onClick={close}><X aria-hidden="true" /></Button></div>
      <Dialog.Description className="break-words text-sm text-muted-foreground">{employeeName} · {period} · {available} available days. Annual cap: 12 days.</Dialog.Description>
      {original && <div className="space-y-1 rounded-lg bg-muted p-3 text-sm"><p>{original.type}: {original.days > 0 ? "+" : ""}{original.days} days</p><p className="whitespace-pre-wrap break-words">{original.reason}</p><p>Already reversed: {original.reversed} · Remaining: {original.remaining} days</p></div>}
      <form onSubmit={previewAdjustment} className="space-y-3"><fieldset disabled={pending || blocked || confirmation.isOpen()} className="space-y-3">
        {!original && <label className="block space-y-1 text-sm">Adjustment type<select className="min-h-11 w-full rounded-lg border bg-background px-3" value={kind} onChange={e => { setKind(e.target.value === "GRANT" ? "GRANT" : "DEDUCTION"); setPreview(null); }}><option value="GRANT">Add Balance</option><option value="DEDUCTION">Deduct Balance</option></select></label>}
        <label className="block space-y-1 text-sm">Whole days (required)<Input type="number" min={1} max={original?.remaining ?? 12} step={1} required value={days} onChange={e => { setDays(e.target.value); setPreview(null); }} /></label>
        {original && <Button type="button" variant="outline" className="min-h-11" onClick={() => { setDays(String(original.remaining)); setPreview(null); }}>Reverse all remaining days</Button>}
        <label className="block space-y-1 text-sm">Reason (required)<Textarea required maxLength={2000} value={reason} onChange={e => { setReason(e.target.value); setPreview(null); }} /></label>
        <Button type="submit" variant="outline" className="min-h-11">{pending ? "Processing…" : "Preview impact"}</Button>
      </fieldset></form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {preview && <div className="space-y-2 rounded-lg border p-3 text-sm"><p>Requested: {original ? "Reversal" : kind} · {days} days</p><p>Available: {preview.before.availableDays} → <strong>{preview.after.availableDays}</strong></p><p>Projected effective entitlement: {preview.after.effectiveEntitlementDays} / 12 days</p><p className="text-muted-foreground">Preview only. Nothing is saved until confirmed.</p><Button className="min-h-11" disabled={pending || blocked} onClick={confirm}>Review and confirm</Button></div>}
      {blocked && <Button className="min-h-11" variant="outline" onClick={() => window.location.reload()}>Reload authoritative data</Button>}
      {confirmation.dialog(error, blocked)}
    </Dialog.Content></Dialog.Portal></Dialog.Root>
  </div>;
}
