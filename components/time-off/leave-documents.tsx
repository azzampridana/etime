import { getLeaveDocuments } from "@/services/time-off-document.service";
import { formatEventTime } from "@/lib/date-time/event-time";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { RecoverLeaveDocument } from "@/components/time-off/recover-document";

export async function LeaveDocuments({ id, audience }: { id: string; audience: "ADMIN" | "USER" }) {
  const data = await getLeaveDocuments(id, audience), invalid = data.status === "REJECTED" || data.status === "CANCELLED";
  const base = audience === "ADMIN" ? `/api/admin/time-off/requests/${id}/documents/pdf` : `/api/time-off/requests/${id}/documents/pdf`;
  const items = [...data.items].sort((a, b) => (a.type === "FINAL" ? 0 : 1) - (b.type === "FINAL" ? 0 : 1) || b.version - a.version);
  return <Card><CardContent className="space-y-4"><h2 className="font-semibold">Leave Documents</h2>
    {invalid && <p role="status" className="text-sm font-medium text-destructive">{data.status}: all documents are historical and NOT VALID as leave authorization.</p>}
    {!items.length && <p className="text-sm text-muted-foreground">No saved document is available. ADMIN can review explicit recovery; preview and download never create snapshots.</p>}
    {items.map(d => <div key={d.id} className="space-y-2 border-t pt-3"><p className="text-sm font-medium">{d.type === "FINAL" ? "Leave Letter" : "Draft — not approval evidence"} · v{d.version}{invalid ? " · Invalid historical document" : ""}</p><p className="text-xs text-muted-foreground">Generated {formatEventTime(d.generatedAt, "Asia/Jakarta")}{d.type === "FINAL" && data.reviewedAt ? ` · Approved ${formatEventTime(data.reviewedAt, "Asia/Jakarta")}` : ""}</p>
      {d.supported ? <div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" asChild><a href={`${base}?type=${d.type}&version=${d.version}&disposition=inline`} target="_blank" rel="noopener noreferrer">Preview {d.type === "DRAFT" ? "Draft" : "Leave Letter"}</a></Button><Button variant={d.type === "FINAL" && !invalid ? "default" : "outline"} className="min-h-11" asChild><a href={`${base}?type=${d.type}&version=${d.version}&disposition=attachment`}>Download {d.type === "DRAFT" ? "Draft" : "Leave Letter"}</a></Button></div> : <p className="text-sm text-destructive">Unsupported document version. Administrator review is required.</p>}
    </div>)}
    {data.canRecoverDraft && <RecoverLeaveDocument id={id} version={data.requestVersion} type="DRAFT" />}
    {data.canRecoverFinal && <RecoverLeaveDocument id={id} version={data.requestVersion} type="FINAL" />}
    {data.status === "PENDING" && !items.some(d => d.type === "DRAFT") && <p className="text-xs text-muted-foreground">An explicit Draft recovery is required before approval of this legacy request.</p>}
    {data.status === "APPROVED" && !items.some(d => d.type === "FINAL") && <p className="text-xs text-muted-foreground">Final document is missing. ADMIN must recover a valid Draft first, then recover Final using persisted approval evidence.</p>}
    {data.status === "CANCELLED" && !items.some(d => d.type === "FINAL") && <p className="text-xs text-muted-foreground">Historical Final recovery requires a valid Draft and matching persisted approval evidence, including its audit. Any recovered document remains CANCELLED and invalid.</p>}
    <p className="text-xs text-muted-foreground">Previously downloaded files cannot be remotely invalidated. Reopen ETime for the latest request status.</p>
  </CardContent></Card>;
}
