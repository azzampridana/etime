import Link from "next/link";
import { requirePageUser } from "@/lib/authorization/page-access";
import { listAdminTimeOffRequests, getTimeOffEmployeeOptions } from "@/services/time-off-admin-request.service";
import { timeOffReviewListSchema } from "@/schemas/time-off-review.schema";
import { RequestSummary } from "@/components/time-off/request-summary";
import { Pagination } from "@/components/admin/pagination";
import { PageHeading } from "@/components/shared/page-heading";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePageUser(true);
  const parsed = timeOffReviewListSchema.safeParse(await searchParams), query = parsed.success ? parsed.data : timeOffReviewListSchema.parse({});
  const data = await listAdminTimeOffRequests(query), employees = await getTimeOffEmployeeOptions("");
  return <div className="mx-auto min-w-0 max-w-6xl space-y-5"><div className="flex flex-wrap items-start justify-between gap-3"><PageHeading title="Time Off Requests" description="Review Annual Leave requests and reservations." /><Button className="min-h-11" asChild><Link href="/admin/time-off/requests/new">Create Request</Link></Button></div>
    <form action="/admin/time-off/requests" className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3">
      <label className="space-y-1 text-sm">Search<Input name="search" maxLength={100} defaultValue={query.search} placeholder="Request number, employee name or number" /></label>
      <label className="space-y-1 text-sm">Status<select name="status" defaultValue={query.status} className="min-h-11 w-full rounded-lg border bg-background px-3">{["PENDING", "ALL", "APPROVED", "REJECTED", "CANCELLED"].map(s => <option key={s}>{s}</option>)}</select></label>
      <label className="space-y-1 text-sm">Employee<select name="employeeId" defaultValue={query.employeeId} className="min-h-11 w-full rounded-lg border bg-background px-3"><option value="">All employees</option>{query.employeeId && !employees.some(e => e.id === query.employeeId) && <option value={query.employeeId}>Selected employee</option>}{employees.map(e => <option key={e.id} value={e.id}>{e.label}</option>)}</select><span className="text-xs text-muted-foreground">First 30 employees; use search for other names or numbers.</span></label>
      <label className="space-y-1 text-sm">Submitted from (WIB)<Input type="date" name="from" defaultValue={query.from} /></label>
      <label className="space-y-1 text-sm">Submitted through (WIB)<Input type="date" name="to" defaultValue={query.to} /></label>
      <div className="flex items-end gap-2"><Button type="submit" className="min-h-11">Apply</Button><Button variant="outline" className="min-h-11" asChild><Link href="/admin/time-off/requests">Clear</Link></Button></div>
    </form>
    {!parsed.success && <p role="status" className="text-sm text-muted-foreground">Invalid filters were reset to defaults.</p>}
    <p className="text-sm text-muted-foreground">{data.total} matching requests across all pages. Newest submissions first.</p>
    {!data.items.length && <Card><CardContent>No requests match these filters.</CardContent></Card>}
    <div className="grid gap-3 lg:grid-cols-2">{data.items.map(r => <Card key={r.id}><CardContent className="space-y-3"><div><h2 className="break-words font-semibold">{r.employee.fullName}</h2><p className="text-xs text-muted-foreground">{r.employee.employeeNumber ?? "No employee number"} · Annual Leave</p></div><RequestSummary request={r} /><p className="break-words text-xs text-muted-foreground">Submitted by: {r.submittedBy}</p><Button variant="outline" className="min-h-11 w-full" asChild><Link href={`/admin/time-off/requests/${r.id}`}>View Details</Link></Button></CardContent></Card>)}</div>
    <Pagination path="/admin/time-off/requests" query={query} page={data.page} pageSize={data.pageSize} total={data.total} compact />
  </div>;
}
