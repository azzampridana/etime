import Link from "next/link";
import { requirePageUser } from "@/lib/authorization/page-access";
import { ApplicationError } from "@/lib/errors/application-error";
import { listTimeOffBalances } from "@/services/time-off-admin.service";
import { timeOffListSchema } from "@/schemas/time-off-admin.schema";
import { PageHeading } from "@/components/shared/page-heading";
import { Pagination } from "@/components/admin/pagination";
import { DataTable } from "@/components/admin/data-table";
import { BalanceMetrics, EligibilityBadge } from "@/components/admin/time-off/balance-display";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePageUser(true);
  const parsed = timeOffListSchema.safeParse(await searchParams);
  const query = parsed.success ? parsed.data : timeOffListSchema.parse({});
  let data: Awaited<ReturnType<typeof listTimeOffBalances>> | null = null, problem = "";
  try { data = await listTimeOffBalances(query); }
  catch (error) { if (error instanceof ApplicationError && error.code.startsWith("TIME_OFF_")) problem = error.message; else throw error; }
  return <div className="mx-auto min-w-0 max-w-7xl space-y-5"><PageHeading title="Employee Balances" description="Manage employee annual leave entitlements, balances, and adjustments." />
    <form className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5" action="/admin/time-off/balances">
      <label className="space-y-1 text-sm">Employee<Input name="search" maxLength={100} placeholder="Name or employee number" defaultValue={query.search} /></label>
      <label className="space-y-1 text-sm">Employment<select name="status" defaultValue={query.status} className="min-h-11 w-full rounded-lg border bg-background px-3"><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive / resigned / terminated</option><option value="ALL">All employees</option></select></label>
      <label className="space-y-1 text-sm">Eligibility<select name="eligibility" defaultValue={query.eligibility} className="min-h-11 w-full rounded-lg border bg-background px-3"><option value="ALL">All</option><option value="ELIGIBLE">Eligible</option><option value="WAITING_PERIOD">Waiting Period</option><option value="EMPLOYMENT_NOT_STARTED">Not Started</option><option value="JOIN_DATE_REQUIRED">Missing Join Date</option><option value="BALANCE_ISSUE">Balance Issue</option></select></label>
      <label className="space-y-1 text-sm">Rows per page<select name="pageSize" defaultValue={query.pageSize} className="min-h-11 w-full rounded-lg border bg-background px-3">{[15, 30, 50].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      <div className="flex items-end gap-2"><Button className="min-h-11" type="submit">Apply</Button><Button className="min-h-11" variant="outline" asChild><Link href="/admin/time-off/balances">Clear</Link></Button></div>
    </form>
    {!parsed.success && <p role="status" className="text-sm text-muted-foreground">Invalid filters were reset to defaults.</p>}
    {problem && <p role="alert" className="rounded-xl border border-destructive/30 bg-card p-4 text-sm text-destructive">{problem}</p>}
    {data && <><BalanceMetrics values={[{ label: "Filtered employees", value: data.summary.total }, { label: "Active eligible", value: data.summary.eligible }, { label: "Active waiting period", value: data.summary.waiting }, { label: "Usable available days", value: data.summary.available }]} />
      <p className="text-xs text-muted-foreground">As of {data.evaluationDate} (Asia/Jakarta). Summaries cover all matching employees, not only this page. Available days exclude inactive employees and balance issues.</p>
      {data.items.length === 0 ? <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">No employees match these filters. Try clearing the filters.</div> : <>
        <div className="hidden md:block"><DataTable label="Employee annual leave balances"><thead><tr>{["Employee", "Join Date", "Eligibility", "Current period", "Accrued", "Approved", "Pending", "Available", ""].map((label, i) => <th key={i} scope="col">{label}</th>)}</tr></thead><tbody>{data.items.map(({ employee: e, result: r, issue }) => <tr key={e.id}>
          <td><p className="font-medium">{e.fullName}</p><p className="text-xs text-muted-foreground">{e.employeeNumber || "No employee number"} · {e.jobTitle || "No position"}</p><p className="text-xs text-muted-foreground">{e.employmentStatus}</p></td><td>{e.joinDate || "Not set"}</td>
          <td><EligibilityBadge result={r} issue={issue} active={e.employmentStatus === "ACTIVE"} /></td><td>{r?.period ? `${r.period.periodStart} – ${r.period.periodEnd}` : "Unavailable"}</td>
          <td>{r?.accrual.accruedDays ?? "—"}</td><td>{r?.balance.approvedDays ?? "—"}</td><td>{r?.balance.pendingDays ?? "—"}</td><td className="font-semibold">{issue ? "Review required" : r?.balance.availableDays ?? "—"}{e.employmentStatus !== "ACTIVE" && <p className="text-xs font-normal text-muted-foreground">Not usable</p>}</td>
          <td><Button variant="outline" className="min-h-11" asChild><Link href={`/admin/time-off/balances/${e.id}`}>View Details</Link></Button></td>
        </tr>)}</tbody></DataTable></div>
        <div className="space-y-3 md:hidden">{data.items.map(({ employee: e, result: r, issue }) => <article key={e.id} className="space-y-3 rounded-xl border bg-card p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="break-words font-semibold">{e.fullName}</h2><p className="text-xs text-muted-foreground">{e.employeeNumber || "No employee number"} · {e.employmentStatus}</p></div><EligibilityBadge result={r} issue={issue} active={e.employmentStatus === "ACTIVE"} /></div><p className="text-sm">{issue ? "Balance requires review" : `${r?.balance.availableDays ?? "—"} days ${e.employmentStatus === "ACTIVE" ? "available" : "historical balance (not usable)"}`}</p><Button variant="outline" className="min-h-11 w-full" asChild><Link href={`/admin/time-off/balances/${e.id}`}>View Details</Link></Button></article>)}</div>
      </>}
      <Pagination path="/admin/time-off/balances" query={query} page={data.page} pageSize={query.pageSize} total={data.summary.total} compact />
    </>}
  </div>;
}
