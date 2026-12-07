import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageUser } from "@/lib/authorization/page-access";
import { ApplicationError } from "@/lib/errors/application-error";
import { timeOffEmployeeId } from "@/schemas/time-off-admin.schema";
import { getTimeOffBalance } from "@/services/time-off-admin.service";
import { PageHeading } from "@/components/shared/page-heading";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { DataTable } from "@/components/admin/data-table";
import { Pagination } from "@/components/admin/pagination";
import { EligibilityBadge, BalanceOverview } from "@/components/admin/time-off/balance-display";
import { AdjustmentForm } from "@/components/admin/time-off/adjustment-form";

export default async function Page({ params, searchParams }: { params: Promise<{ employeeId: string }>; searchParams: Promise<{ page?: string }> }) {
  await requirePageUser(true);
  const id = timeOffEmployeeId.safeParse((await params).employeeId);
  if (!id.success) notFound();
  let data: Awaited<ReturnType<typeof getTimeOffBalance>>;
  try { data = await getTimeOffBalance(id.data, Number((await searchParams).page ?? 1)); }
  catch (error) { if (error instanceof ApplicationError && error.code === "TIME_OFF_NOT_FOUND") notFound(); throw error; }
  const { employee: e, result: r, issue } = data, active = e.employmentStatus === "ACTIVE";
  const canAdjust = active && !!r?.eligibility.isEligible && r.periodStatus === "ACTIVE" && !issue;
  const period = r?.period ? `${r.period.periodStart} – ${r.period.periodEnd}` : "Unavailable";
  const stamp = (value: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(value));
  return <div className="mx-auto min-w-0 max-w-6xl space-y-5">
    <Button variant="outline" className="min-h-11" asChild><Link href="/admin/time-off/balances">Employee Balances</Link></Button>
    <PageHeading title={e.fullName} description={`${e.employeeNumber || "No employee number"} · ${e.jobTitle || "No position"}`} />
    <Card><CardHeader><CardTitle>Employment and anniversary period</CardTitle></CardHeader><CardContent className="space-y-4 text-sm">
      <EligibilityBadge result={r} issue={issue} active={active} />
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[
        ["Employment status", e.employmentStatus], ["Join Date", e.joinDate ?? "Not set"], ["Eligibility date", r?.eligibility.eligibilityDate ?? "Unavailable"],
        ["Current anniversary period", period], ["Next period starts", r?.period?.nextPeriodStart ?? "Unavailable"], ["Next accrual", r?.accrual.nextAccrualDate ?? "None in current period"],
        ["Days until expiration", r?.expiration?.daysUntilExpiration ?? "Unavailable"], ["Evaluation date (WIB)", r?.evaluationDate ?? "Unavailable"],
      ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-medium">{value}</dd></div>)}</dl>
      {issue && <p role="alert" className="text-destructive">{issue} Adjustments are disabled; no replacement balance has been invented.</p>}
      {canAdjust ? <AdjustmentForm employeeId={e.id} employeeName={e.fullName} period={period} available={r?.balance.availableDays ?? 0} /> : <p className="text-muted-foreground">Adjustments require an active, eligible employee and a valid current period without integrity issues.</p>}
    </CardContent></Card>
    {r && <><BalanceOverview result={r} active={active} issue={issue} /><Card><CardHeader><CardTitle>Regular accrual schedule</CardTitle></CardHeader><CardContent>
      <p className="mb-3 text-sm text-muted-foreground">Calendar dates use Asia/Jakarta. Upcoming accrual is informational and cannot be spent now.</p>
      {r.accrual.schedule.length ? <DataTable label="Current period accrual schedule"><thead><tr><th scope="col">Event</th><th scope="col">Date</th><th scope="col">Cumulative regular days</th><th scope="col">Status</th></tr></thead><tbody>{r.accrual.schedule.map(row => <tr key={row.accrualDate}><td>Month {row.monthNumber}</td><td>{row.accrualDate}</td><td>{row.accruedDays}</td><td>{row.isAccrued ? "Accrued" : "Upcoming"}</td></tr>)}</tbody></DataTable> : <p className="text-sm">No current accrual schedule. Complete or review Join Date first.</p>}
    </CardContent></Card></>}
    <Card><CardHeader><CardTitle>Current-period adjustment history</CardTitle></CardHeader><CardContent className="space-y-3">
      <p className="text-sm text-muted-foreground">Immutable entries, newest first. Reversal adds a new entry; originals are never edited or deleted.</p>
      {!data.history.length && <p className="text-sm">{issue ? "History unavailable until the balance issue is reviewed." : "No adjustments in this period."}</p>}
      {data.history.map(row => <article key={row.id} className="space-y-2 rounded-lg border p-3 text-sm"><div className="flex flex-wrap items-start justify-between gap-2"><strong>{row.type} · {row.days > 0 ? "+" : ""}{row.days} days</strong><span className="text-xs text-muted-foreground">{stamp(row.createdAt)} WIB · {row.actor}</span></div>
        <p className="whitespace-pre-wrap break-words">{row.reason}</p><p className="break-all text-xs text-muted-foreground">Reference: {row.id}{row.originalId && ` · Original: ${row.originalId}`}</p>
        {row.type !== "REVERSAL" && <p>{row.reversed === 0 ? "Not reversed" : row.remaining === 0 ? "Fully reversed" : "Partially reversed"} · Reversed: {row.reversed} · Remaining: {row.remaining} days</p>}
        {canAdjust && row.type !== "REVERSAL" && row.remaining > 0 && <AdjustmentForm employeeId={e.id} employeeName={e.fullName} period={period} available={r?.balance.availableDays ?? 0} original={row} />}
      </article>)}
      {r && <Pagination path={`/admin/time-off/balances/${e.id}`} query={{}} page={data.page} pageSize={15} total={r.balance.adjustmentCount} compact />}
    </CardContent></Card>
  </div>;
}
