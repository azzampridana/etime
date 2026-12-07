import { requirePageUser } from "@/lib/authorization/page-access";
import { getTimeOffEmployeeHistory } from "@/services/time-off-report.service";
import { timeOffPeriodListSchema } from "@/schemas/time-off-report.schema";
import { PageHeading } from "@/components/shared/page-heading";
import { Pagination } from "@/components/admin/pagination";
import { HistoryNotice, PeriodFigures, ReportLink, ReportSection } from "@/components/admin/time-off/report-display";

export const dynamic = "force-dynamic";
export default async function Page({ params, searchParams }: { params: Promise<{ employeeId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePageUser(true);
  const { employeeId } = await params, parsed = timeOffPeriodListSchema.safeParse(await searchParams);
  const data = await getTimeOffEmployeeHistory(employeeId, parsed.success ? parsed.data : {});
  return <div className="mx-auto min-w-0 max-w-6xl space-y-5"><PageHeading title={`${data.employee.fullName} · Period History`} description={`${data.employee.employeeNumber ?? "No employee number"} · ${data.employee.employmentStatus}`} />
    <div className="flex flex-wrap gap-2"><ReportLink href="/admin/time-off/history">Employee History</ReportLink><ReportLink href={`/admin/time-off/balances/${employeeId}`}>Current Balance (persisted or derived)</ReportLink></div><HistoryNotice date={data.date} />
    {!parsed.success && <p role="status">Invalid page was reset to page 1.</p>}
    {!data.items.length && <ReportSection title="Not Recorded"><p>No persisted anniversary periods. Current balances may be derived on the balance page; this is not evidence of historical unused entitlement.</p></ReportSection>}
    {data.items.map(p => <ReportSection key={p.id} title={`${p.start} – ${p.end}`}><p className="text-muted-foreground">Persisted period{p.result ? ` ${p.result.period?.periodNumber} · ${p.result.periodStatus}` : " · Integrity review required"}</p><PeriodFigures result={p.result} issue={p.issue} /><ReportLink href={`/admin/time-off/history/${employeeId}/${p.id}`}>Period Details</ReportLink></ReportSection>)}
    <Pagination path={`/admin/time-off/history/${employeeId}`} query={{}} page={data.page} pageSize={data.pageSize} total={data.total} compact />
  </div>;
}
