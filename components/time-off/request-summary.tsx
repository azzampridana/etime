import type { UserTimeOffRequestDto } from "@/mappers/time-off-request.mapper";
import { formatEventTime } from "@/lib/date-time/event-time";
export function RequestSummary({ request, detail = false }: { request: UserTimeOffRequestDto; detail?: boolean }) {
  const colors = { PENDING: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300", APPROVED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300", REJECTED: "bg-destructive/10 text-destructive", CANCELLED: "bg-muted text-muted-foreground" };
  return <div className="space-y-3 text-sm"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold">Annual Leave · {request.totalDays} {request.totalDays === 1 ? "day" : "days"}</p><p className="mt-1 break-all text-xs text-muted-foreground">{request.requestNumber}</p></div><span className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${colors[request.status]}`}>{request.status}</span></div>
    <ul aria-label="Individual leave dates" className="flex flex-wrap gap-2">{request.dates.map(date => <li key={date} className="rounded-md border px-2 py-1"><time dateTime={date}>{date}</time></li>)}</ul>
    <p className="text-xs text-muted-foreground">Submitted {formatEventTime(request.submittedAt, "Asia/Jakarta")}</p>
    {detail && <><div><h2 className="font-medium">Reason for leave</h2><p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{request.reason}</p></div>
      {request.reviewedAt && <p>Reviewed {formatEventTime(request.reviewedAt, "Asia/Jakarta")}</p>}
      {request.rejectionReason && <div><h2 className="font-medium">Rejection reason</h2><p className="whitespace-pre-wrap break-words">{request.rejectionReason}</p></div>}
      {request.cancelledAt && <p>Cancelled {formatEventTime(request.cancelledAt, "Asia/Jakarta")}</p>}
      {request.cancellationReason && <div><h2 className="font-medium">Cancellation reason</h2><p className="whitespace-pre-wrap break-words">{request.cancellationReason}</p></div>}
    </>}
  </div>;
}
