import { requirePageUser } from "@/lib/authorization/page-access";
import { getTimeOffOverview } from "@/services/time-off-report.service";
import { timeOffOverviewSchema } from "@/schemas/time-off-report.schema";
import { PageHeading } from "@/components/shared/page-heading";
import { BalanceMetrics } from "@/components/admin/time-off/balance-display";
import { ReportLink, ReportSection } from "@/components/admin/time-off/report-display";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
type Overview = Awaited<ReturnType<typeof getTimeOffOverview>>;
function Schedule({ data }: { data: Overview["today"] }) {
  return <><p className="text-muted-foreground">Showing {data.items.length} of {data.total} matching requests (up to 20, employee name order).</p>
    {!data.total && <p>No approved leave scheduled in this window.</p>}
    <ul className="space-y-3">{data.items.map(r => <li key={r.id} className="space-y-2 rounded-lg border p-3"><p className="break-words font-medium">{r.employee.fullName} <span className="font-normal text-muted-foreground">{r.employee.employeeNumber ?? "No employee number"}</span></p><p className="break-all text-xs text-muted-foreground">{r.requestNumber} · {r.dates.length} matching days</p><p className="break-words">{r.dates.join(", ")}</p><ReportLink href={`/admin/time-off/requests/${r.id}`}>View Request</ReportLink></li>)}</ul></>;
}
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePageUser(true);
  const parsed = timeOffOverviewSchema.safeParse(await searchParams);
  const data = await getTimeOffOverview(parsed.success ? parsed.data : {});
  return <div className="mx-auto min-w-0 max-w-6xl space-y-5"><PageHeading title="Time Off Overview" description={`Approved leave scheduling and current balances · ${data.date} WIB`} />
    <div className="flex flex-wrap gap-2"><ReportLink href="/admin/time-off/requests">Requests</ReportLink><ReportLink href="/admin/time-off/balances">Employee Balances</ReportLink><ReportLink href="/admin/time-off/history">History</ReportLink></div>
    <BalanceMetrics values={[
      { label: "Eligible active employees", value: data.employees.eligible ?? "Unavailable" },
      { label: "Pending requests · all periods", value: data.counts.pending },
      { label: "Currently approved · reviewed this month", value: data.counts.approvedThisMonth },
      { label: "On leave today · distinct employees", value: data.counts.onLeaveToday },
    ]} />
    <p className="text-sm text-muted-foreground">Eligibility requires an active employee with a started join date and eligibility reached, even with zero available balance. Unknown eligibility: {data.employees.unknownEligibility ?? "Unavailable"}. Pending includes inactive employees and expired periods. Monthly approvals use review timestamps in the current WIB month. Scheduled leave is not attendance verification.</p>
    {data.employees.unavailable && <p role="status" className="rounded-lg border p-3 text-sm text-destructive">{data.employees.unavailable}</p>}
    {data.counts.overduePending > 0 && <ReportSection title="Overdue Pending"><p>{data.counts.overduePending} unresolved requests have past leave dates or an expired original period. Approval is unavailable under current policy; existing review actions remain authoritative.</p><ReportLink href="/admin/time-off/requests?status=PENDING">Review Pending Requests</ReportLink></ReportSection>}
    <form action="/admin/time-off" className="flex flex-wrap items-end gap-3"><label className="space-y-1 text-sm">Calendar year<Input name="year" type="number" min={1000} max={9998} defaultValue={data.year} /></label><Button type="submit" className="min-h-11">Apply Year</Button></form>
    {!parsed.success && <p role="status" className="text-sm text-muted-foreground">Invalid year was reset to the current year.</p>}
    <div className="grid gap-4 lg:grid-cols-2"><ReportSection title={`Approved leave days · ${data.year}`}><p className="text-muted-foreground">Individual leave dates for currently APPROVED requests, including future scheduled dates. Calendar year, not anniversary entitlement year.</p><table className="w-full text-left text-sm"><caption className="sr-only">Approved scheduled leave days by month</caption><thead><tr><th className="py-2">Month</th><th className="text-right">Days</th></tr></thead><tbody>{data.months.map(m => <tr key={m.month} className="border-t"><td className="py-2">{months[m.month - 1]}</td><td className="text-right tabular-nums">{m.count}</td></tr>)}</tbody></table></ReportSection>
    <ReportSection title={`Current request statuses · submitted in ${data.year}`}><p className="text-muted-foreground">All matching submissions within the WIB calendar year. Current status, not historical status-at-date.</p><table className="w-full text-left text-sm"><caption className="sr-only">Request status distribution</caption><thead><tr><th className="py-2">Status</th><th className="text-right">Requests</th></tr></thead><tbody>{["PENDING", "APPROVED", "REJECTED", "CANCELLED"].map(status => <tr key={status} className="border-t"><td className="py-3">{status}</td><td className="text-right tabular-nums">{data.counts.distribution.find(r => r.status === status)?.count ?? 0}</td></tr>)}</tbody></table><ReportLink href={`/admin/time-off/requests?status=ALL&from=${data.year}-01-01&to=${data.year}-12-31`}>View Requests</ReportLink></ReportSection></div>
    <div className="grid gap-4 lg:grid-cols-2"><ReportSection title="On Leave Today"><Schedule data={data.today} /></ReportSection><ReportSection title={`Upcoming Leave · tomorrow through ${data.upcomingThrough}`}><Schedule data={data.upcoming} /></ReportSection></div>
    <ReportSection title="Expiring balances · today through the next 30 days"><p className="text-muted-foreground">Current unused available balance, not guaranteed future expired entitlement. No forecast of accrual or decisions. Positive balances only; active employees. Showing {data.employees.expiring.length} of {data.employees.expiringTotal} calculated matching balances, earliest expiration first.</p>
      {!data.employees.expiring.length && <p>{data.employees.unavailable ? "Expiring balances unavailable." : "No positive expiring balance found among successfully evaluated periods."}</p>}
      <div className="grid gap-3 md:grid-cols-2">{data.employees.expiring.map(r => <div key={r.employee.id} className="space-y-2 rounded-lg border p-3"><p className="break-words font-medium">{r.employee.fullName} · {r.employee.employeeNumber ?? "No employee number"}</p><p>{r.mode} · Period {r.result.period?.periodNumber}: {r.result.period?.periodStart} – {r.result.period?.periodEnd}</p><p><strong>{r.result.balance.availableDays} available days</strong> · Ends in {r.result.expiration?.daysUntilExpiration} days</p><p>{r.result.balance.pendingDays} days reserved Pending{r.result.balance.pendingDays > 0 ? " — unresolved requests may change expiration." : "."}</p><ReportLink href={`/admin/time-off/balances/${r.employee.id}`}>View Balance</ReportLink></div>)}</div>
      {data.employees.warningTotal > 0 && <div role="status" className="space-y-2 text-destructive"><p>{data.employees.warningTotal} employees require data review; coverage is incomplete. Showing up to 20 warnings, never substituting zero.</p><ul className="space-y-2">{data.employees.warnings.map(w => <li key={w.employee.id} className="break-words">{w.employee.fullName}: {w.message}</li>)}</ul><ReportLink href="/admin/time-off/balances?eligibility=BALANCE_ISSUE">Review Balance Issues</ReportLink></div>}
    </ReportSection>
  </div>;
}
