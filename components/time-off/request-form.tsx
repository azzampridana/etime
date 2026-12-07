"use client";
import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirmDialog } from "@/components/shared/confirm-dialog";
import { useNotification } from "@/components/shared/notification-provider";
import { createTimeOffRequestSchema, cancelTimeOffRequestSchema } from "@/schemas/time-off-request.schema";

type Props = { mode: "create"; available: number; today: string; periodEnd: string; employeeId?: string } | { mode: "cancel"; id: string; version: number };
export function RequestForm(props: Props) {
  const router = useRouter(), notify = useNotification(), confirmation = useConfirmDialog(), busy = useRef(false);
  const [dates, setDates] = useState<string[]>([""]), [reason, setReason] = useState(""), [error, setError] = useState("");
  const [pending, setPending] = useState(false), [blocked, setBlocked] = useState(false), [notice, setNotice] = useState("");
  const admin = props.mode === "create" && Boolean(props.employeeId);
  const destination = admin ? "/admin/time-off/requests" : "/time-off";
  function submit(event: FormEvent) {
    event.preventDefault(); if (busy.current || blocked || confirmation.isOpen()) return;
    const parsed = props.mode === "create" ? createTimeOffRequestSchema.safeParse({ days: dates.length, dates, reason }) : cancelTimeOffRequestSchema.safeParse({ version: props.version, reason });
    if (!parsed.success) { setError(parsed.error.issues.map(i => i.message).join(" ")); return; }
    if (props.mode === "create" && (dates.length > props.available || dates.some(d => d < props.today || d > props.periodEnd))) { setError("Select dates within the current period and available balance."); return; }
    setError("");
    const endpoint = props.mode === "create" ? admin ? "/api/admin/time-off/requests" : "/api/time-off/requests" : `/api/time-off/requests/${props.id}/cancel`;
    confirmation.request({ title: props.mode === "create" ? "Submit Annual Leave?" : "Cancel Pending request?",
      description: props.mode === "create" ? "Pending requests reserve balance immediately. ADMIN will verify the selected dates." : "Cancellation preserves this request and releases its reservation only in its original period.",
      context: props.mode === "create" ? <p className="text-sm break-words">{dates.length} days: {[...dates].sort().join(", ")}</p> : undefined,
      variant: "warning", confirmLabel: props.mode === "create" ? "Submit request" : "Cancel request", cancelLabel: "Continue editing",
      onConfirm: async () => {
        if (busy.current || blocked) return false;
        busy.current = true; setPending(true);
        try {
          const payload = props.mode === "create" && props.employeeId ? { ...parsed.data, employeeId: props.employeeId } : parsed.data;
          const response = await fetch(endpoint, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
          const body: unknown = await response.json();
          if (!response.ok) {
            const message = typeof body === "object" && body !== null && "message" in body && typeof body.message === "string" ? body.message : "Unable to complete the request. Reload before retrying.";
            setError(message); setBlocked(![400, 422].includes(response.status)); return false;
          }
          // No reliance on browser-computed balance or an unverified response ID.
          if (typeof body !== "object" || body === null || !("success" in body) || body.success !== true) throw new Error("Unconfirmed outcome");
        } catch {
          setError("Outcome unknown. Reload and inspect request history before retrying."); setBlocked(true); return false;
        } finally { busy.current = false; setPending(false); }
        const message = props.mode === "create" ? "Request submitted. Pending leave reserves your balance." : "Request cancelled. Its original-period reservation has been released.";
        setNotice(message); notify("success", message); setBlocked(true);
        try { router.push(destination); router.refresh(); } catch { setNotice(`${message} Reload to view the latest data.`); }
        return true;
      } });
  }
  return <div className="space-y-4"><form onSubmit={submit} className="space-y-4"><fieldset disabled={pending || blocked || confirmation.isOpen()} className="space-y-4">
    <legend className="sr-only">{props.mode === "create" ? "Annual Leave request" : "Cancel Pending request"}</legend>
    {props.mode === "create" && <><p className="text-sm font-medium">Leave Type: Annual Leave</p>
      <label className="block space-y-1 text-sm">Number of Leave Days (required)<select className="min-h-11 w-full rounded-lg border bg-background px-3" value={dates.length} onChange={e => { const quantity = Number(e.target.value); setDates(current => Array.from({ length: quantity }, (_, i) => current[i] ?? "")); }}>
        {Array.from({ length: props.available }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      <div className="grid gap-3 sm:grid-cols-2">{dates.map((date, index) => <label key={index} className="block space-y-1 text-sm">Leave Date {index + 1} (required)<Input type="date" required min={props.today} max={props.periodEnd} value={date} onChange={e => setDates(current => current.map((d, i) => i === index ? e.target.value : d))} /></label>)}</div>
      <p className="text-sm text-muted-foreground">Available: {props.available} · Requested: {dates.length} · Projected remaining: {props.available - dates.length} days. Preview only; the server rechecks on submission.</p>
      <p className="text-xs text-muted-foreground">Dates use Asia/Jakarta. Non-consecutive days are allowed. Weekends and holidays are not automatically excluded. Pending requests reserve balance.</p>
    </>}
    <label className="block space-y-1 text-sm">{props.mode === "create" ? "Reason for Leave (required)" : "Cancellation reason (required)"}<Textarea required maxLength={2000} value={reason} onChange={e => setReason(e.target.value)} /></label>
    <Button type="submit" className="min-h-11 w-full sm:w-auto" variant={props.mode === "cancel" ? "outline" : "default"}>{pending ? "Processing…" : props.mode === "create" ? "Review request" : "Review cancellation"}</Button>
  </fieldset></form>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}{notice && <p role="status" className="text-sm">{notice}</p>}
    {blocked && <Button variant="outline" className="min-h-11" onClick={() => window.location.assign(destination)}>Reload balance and history</Button>}
    {confirmation.dialog(error, blocked)}
  </div>;
}
