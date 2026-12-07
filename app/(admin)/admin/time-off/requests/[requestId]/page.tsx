import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageUser } from "@/lib/authorization/page-access";
import { getAdminTimeOffRequest } from "@/services/time-off-admin-request.service";
import { timeOffRequestId } from "@/schemas/time-off-request.schema";
import { ApplicationError } from "@/lib/errors/application-error";
import { RequestSummary } from "@/components/time-off/request-summary";
import { RequestDecisions } from "@/components/admin/time-off/request-decisions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LeaveDocuments } from "@/components/time-off/leave-documents";

export default async function Page({ params }: { params: Promise<{ requestId: string }> }) {
  await requirePageUser(true);
  const parsed = timeOffRequestId.safeParse((await params).requestId);
  if (!parsed.success) notFound();
  let data: Awaited<ReturnType<typeof getAdminTimeOffRequest>>;
  try { data = await getAdminTimeOffRequest(parsed.data); }
  catch (error) { if (error instanceof ApplicationError && error.code === "TIME_OFF_NOT_FOUND") notFound(); throw error; }
  const r = data.request, historical = data.today > r.period.end;
  return <div className="mx-auto min-w-0 max-w-4xl space-y-4"><Button variant="outline" asChild><Link href="/admin/time-off/requests">Requests</Link></Button><h1 className="text-2xl font-semibold">Annual Leave Request</h1>
    <Card><CardContent className="space-y-4"><div><h2 className="break-words text-lg font-semibold">{r.employee.fullName}</h2><p className="text-sm text-muted-foreground">{r.employee.employeeNumber ?? "No employee number"} · {r.employee.employmentStatus}</p></div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-muted-foreground">Join Date</dt><dd>{r.employee.joinDate ?? "Not set"}</dd></div><div><dt className="text-muted-foreground">Frozen eligibility date</dt><dd>{r.period.eligibilityDate}</dd></div><div><dt className="text-muted-foreground">Original anniversary period</dt><dd>{r.period.start} - {r.period.end}</dd></div><div><dt className="text-muted-foreground">Submission</dt><dd className="break-words">{data.submissionMode} · {r.submittedBy}</dd></div></dl>
      <RequestSummary request={r} detail />
    </CardContent></Card>
    <Card><CardContent className="space-y-2"><h2 className="font-semibold">{historical ? "Historical request period" : "Original request period"} balance</h2><p className="text-sm">Raw unreserved balance: {data.originalBalance?.beforeRaw ?? "Unavailable - administrative review required"}</p><p className="text-xs text-muted-foreground">Calculated as of {data.today} (Asia/Jakarta) using the original period and current ledger statuses. This is not a reconstructed balance at submission. {historical ? "Expired entitlement is not usable in the current period." : "Pending reservations are already included."}</p><Button variant="outline" className="h-auto min-h-11 max-w-full whitespace-normal" asChild><Link href={`/admin/time-off/balances/${r.employee.id}`}>View current employee balance</Link></Button></CardContent></Card>
    <Card><CardContent className="space-y-2 text-sm"><h2 className="font-semibold">Decision information</h2><p className="break-words">Reviewed by: {r.reviewedBy ?? "Not reviewed"}</p><p className="break-words">Cancelled by: {r.cancelledBy ?? "Not cancelled"}</p><p className="text-xs text-muted-foreground">Decision timestamps and reasons are shown above. Actor names are current account labels; historical submission origin is shown only when recorded.</p></CardContent></Card>
    <LeaveDocuments id={r.id} audience="ADMIN" />
    <RequestDecisions key={`${r.id}:${r.version}`} id={r.id} version={r.version} status={r.status} approvalIssue={data.approvalIssue} cancellationIssue={data.cancellationIssue} />
  </div>;
}
