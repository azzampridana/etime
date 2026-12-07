import Link from "next/link";
import { requirePageUser } from "@/lib/authorization/page-access";
import { getTimeOffEmployeeOptions } from "@/services/time-off-admin-request.service";
import { getTimeOffBalance } from "@/services/time-off-admin.service";
import { timeOffEmployeeId } from "@/schemas/time-off-admin.schema";
import { ApplicationError } from "@/lib/errors/application-error";
import { RequestForm } from "@/components/time-off/request-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePageUser(true);
  const query = await searchParams, search = typeof query.search === "string" ? query.search.trim().slice(0, 100) : "";
  const employees = await getTimeOffEmployeeOptions(search), selected = timeOffEmployeeId.safeParse(query.employeeId);
  let data: Awaited<ReturnType<typeof getTimeOffBalance>> | null = null, problem = "";
  if (selected.success) {
    try { data = await getTimeOffBalance(selected.data); }
    catch (error) { if (error instanceof ApplicationError && error.code.startsWith("TIME_OFF_")) problem = error.message; else throw error; }
  }
  const r = data?.result;
  return <div className="mx-auto min-w-0 max-w-3xl space-y-4"><Button variant="outline" asChild><Link href="/admin/time-off/requests">Requests</Link></Button><h1 className="text-2xl font-semibold">Create Request on Behalf</h1><p className="text-sm text-muted-foreground">Creates a Pending Annual Leave request. Normal approval is still required. A linked login account is not required.</p>
    <Card><CardContent className="space-y-3"><form action="/admin/time-off/requests/new" className="flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1 space-y-1 text-sm">Find employee<Input name="search" maxLength={100} defaultValue={search} placeholder="Name or employee number" /></label><Button type="submit" className="min-h-11">Search</Button></form><p className="text-xs text-muted-foreground">Up to 30 matches. Refine the search if your employee is not listed.</p>
      <div className="flex flex-wrap gap-2">{employees.map(e => <Button key={e.id} variant={selected.success && e.id === selected.data ? "default" : "outline"} className="h-auto min-h-11 max-w-full whitespace-normal text-left" asChild><Link href={`/admin/time-off/requests/new?${new URLSearchParams({ employeeId: e.id, search })}`}>{e.label}</Link></Button>)}</div>{!employees.length && <p className="text-sm text-muted-foreground">No employees match.</p>}
    </CardContent></Card>
    {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
    {data && <Card><CardContent className="space-y-3"><h2 className="break-words font-semibold">{data.employee.fullName}</h2><p className="text-sm">{data.employee.employmentStatus} · Join Date: {data.employee.joinDate ?? "Not set"}</p><p className="text-sm">Eligibility date: {r?.eligibility.eligibilityDate ?? "Unavailable"} · Available: {data.issue ? "Unavailable" : r?.balance.availableDays ?? "Unavailable"} days</p><p className="text-sm text-muted-foreground">{r?.period ? `Current period: ${r.period.periodStart} - ${r.period.periodEnd}` : "No current period"}</p>
      {data.issue && <p role="alert" className="text-sm text-destructive">{data.issue}</p>}
      {r?.canRequest && r.period && !data.issue ? <RequestForm key={data.employee.id} mode="create" employeeId={data.employee.id} available={r.balance.availableDays} today={r.evaluationDate} periodEnd={r.period.periodEnd} /> : <p className="text-sm text-muted-foreground">Request unavailable: active employment, eligibility, a current period and sufficient healthy accrued balance are required.</p>}
    </CardContent></Card>}
  </div>;
}
