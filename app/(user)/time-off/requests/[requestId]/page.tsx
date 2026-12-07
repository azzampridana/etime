import Link from "next/link";
import { notFound } from "next/navigation";
import { getMyTimeOffRequest } from "@/services/time-off-user.service";
import { ApplicationError } from "@/lib/errors/application-error";
import { timeOffRequestId } from "@/schemas/time-off-request.schema";
import { RequestForm } from "@/components/time-off/request-form";
import { RequestSummary } from "@/components/time-off/request-summary";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LeaveDocuments } from "@/components/time-off/leave-documents";
export default async function Page({ params }: { params: Promise<{ requestId: string }> }) {
  const id = timeOffRequestId.safeParse((await params).requestId);
  if (!id.success) notFound();
  let request: Awaited<ReturnType<typeof getMyTimeOffRequest>>;
  try { request = await getMyTimeOffRequest(id.data); }
  catch (error) { if (error instanceof ApplicationError && error.code === "TIME_OFF_NOT_FOUND") notFound(); throw error; }
  return <div className="space-y-4"><Button variant="outline" className="min-h-11" asChild><Link href="/time-off">My Time Off</Link></Button><h1 className="text-xl font-semibold">Leave Request</h1>
    <Card><CardContent><RequestSummary request={request} detail /></CardContent></Card>
    <LeaveDocuments id={request.id} audience="USER" />
    {request.status === "PENDING" && <Card><CardContent className="space-y-3"><h2 className="font-semibold">Cancel Pending Request</h2><p className="text-sm text-muted-foreground">You may cancel this Pending request even after its dates or period have passed. Historical leave is not transferred into your current period.</p><RequestForm mode="cancel" id={request.id} version={request.version} /></CardContent></Card>}
  </div>;
}
