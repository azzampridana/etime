"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useConfirmDialog } from "@/components/shared/confirm-dialog";
export function RecoverLeaveDocument({ id, version, type }: { id: string; version: number; type: "DRAFT" | "FINAL" }) {
  const confirm = useConfirmDialog(), router = useRouter(), busy = useRef(false);
  const [error, setError] = useState(""), [blocked, setBlocked] = useState(false), [saved, setSaved] = useState(false);
  function recover() {
    if (busy.current || blocked || confirm.isOpen()) return;
    setError("");
    confirm.request({ title: `Recover missing ${type} document?`, variant: "warning", confirmLabel: "Generate recovered snapshot", cancelLabel: "Go back",
      description: "This explicitly creates an immutable reconstructed document. Available current profile/account labels may differ from historical identity and will be marked as such. Original request and decision timestamps remain unchanged. Existing documents will not be replaced.",
      onConfirm: async () => {
        if (busy.current) return false;
        busy.current = true;
        try {
          const response = await fetch(`/api/admin/time-off/requests/${id}/documents/recover`, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, version, acknowledged: true }) });
          const body: unknown = await response.json();
          if (!response.ok) {
            setError(typeof body === "object" && body !== null && "message" in body && typeof body.message === "string" ? body.message : "Recovery could not be confirmed. Reload before retrying.");
            setBlocked(response.status !== 400); return false;
          }
          if (!body || typeof body !== "object" || !("success" in body) || body.success !== true) throw new Error("Unconfirmed outcome");
        } catch { setError("Outcome unknown. Reload and inspect documents before retrying."); setBlocked(true); return false; }
        finally { busy.current = false; }
        setSaved(true); setBlocked(true);
        try { router.refresh(); } catch { setError("Snapshot saved. Reload to view the document."); }
        return true;
      } });
  }
  return <div className="space-y-2"><Button variant="outline" className="min-h-11" disabled={blocked || confirm.isOpen()} onClick={recover}>Recover missing {type}</Button>
    {saved && <p role="status" className="text-sm">Snapshot saved. Reload if it has not appeared.</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {blocked && <Button variant="outline" onClick={() => window.location.reload()}>Reload documents</Button>}{confirm.dialog(error, blocked)}</div>;
}
