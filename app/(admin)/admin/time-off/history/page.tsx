import { requirePageUser } from "@/lib/authorization/page-access";
import { listTimeOffHistory } from "@/services/time-off-report.service";
import { timeOffHistorySchema } from "@/schemas/time-off-report.schema";
import { PageHeading } from "@/components/shared/page-heading";
import { Pagination } from "@/components/admin/pagination";
import { ReportLink, ReportSection } from "@/components/admin/time-off/report-display";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePageUser(true);
  const parsed = timeOffHistorySchema.safeParse(await searchParams), query = parsed.success ? parsed.data : timeOffHistorySchema.parse({});
  const data = await listTimeOffHistory(query);
  return <div className="mx-auto min-w-0 max-w-6xl space-y-5"><PageHeading title="Time Off History" description="Recorded employee anniversary periods, including inactive employees and employees without login accounts." /><ReportLink href="/admin/time-off">Overview</ReportLink>
    <form action="/admin/time-off/history" className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"><label className="space-y-1 text-sm">Search<Input name="search" maxLength={100} defaultValue={query.search} placeholder="Employee name or number" /></label>
      <label className="space-y-1 text-sm">Employment status<select className="min-h-11 w-full rounded-lg border bg-background px-3" name="status" defaultValue={query.status}>{["ALL", "ACTIVE", "INACTIVE", "RESIGNED", "TERMINATED"].map(s => <option key={s}>{s}</option>)}</select></label>
      <label className="space-y-1 text-sm">Period records<select className="min-h-11 w-full rounded-lg border bg-background px-3" name="records" defaultValue={query.records}><option value="RECORDED">Recorded periods</option><option value="NOT_RECORDED">Not Recorded</option><option value="ALL">All employees</option></select></label><div className="flex items-end gap-2"><Button type="submit" className="min-h-11">Apply</Button><ReportLink href="/admin/time-off/history">Clear</ReportLink></div>
    </form>
    {!parsed.success && <p role="status">Invalid filters were reset to defaults.</p>}
    <p className="text-sm text-muted-foreground">{data.total} employees. Expired recorded periods ended before {data.date} WIB. Counts never include inferred history.</p>
    {!data.items.length && <ReportSection title="No matching employees"><p>Change the filters to include employees without recorded periods.</p></ReportSection>}
    <div className="grid gap-3 lg:grid-cols-2">{data.items.map(e => <ReportSection key={e.id} title={e.fullName}><p className="break-words text-muted-foreground">{e.employeeNumber ?? "No employee number"} · {e.employmentStatus}</p><dl className="grid grid-cols-2 gap-2"><dt>Join date</dt><dd>{e.joinDate ?? "Not provided"}</dd><dt>Persisted periods</dt><dd>{e.persistedCount}</dd><dt>Expired recorded periods</dt><dd>{e.expiredCount}</dd></dl>{!e.persistedCount && <p>Not Recorded</p>}<ReportLink href={`/admin/time-off/history/${e.id}`}>Period History</ReportLink></ReportSection>)}</div>
    <Pagination path="/admin/time-off/history" query={query} page={data.page} pageSize={data.pageSize} total={data.total} compact />
  </div>;
}
