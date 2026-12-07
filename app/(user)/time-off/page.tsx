import Link from "next/link";
import { getMyTimeOff } from "@/services/time-off-user.service";
import { timeOffHistorySchema } from "@/schemas/time-off-request.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Pagination } from "@/components/admin/pagination";
import { RequestSummary } from "@/components/time-off/request-summary";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const parsed = timeOffHistorySchema.safeParse(await searchParams), query = parsed.success ? parsed.data : timeOffHistorySchema.parse({});
  const data = await getMyTimeOff(query);
  if (!data) return <div className="space-y-3"><h1 className="text-xl font-semibold">My Time Off</h1><Card><CardContent>No Employee profile is linked to your account. Contact ADMIN to link your profile before using Time Off.</CardContent></Card></div>;
  const r = data.result;
  const reasons: Record<string, string> = { EMPLOYEE_INACTIVE: "Employment is inactive. You may still view history and cancel Pending requests.", JOIN_DATE_REQUIRED: "Join Date is missing. Contact ADMIN.", EMPLOYMENT_NOT_STARTED: "Your employment has not started.", WAITING_PERIOD: "Accrued days remain locked until your eligibility date.", NO_ACTIVE_PERIOD: "There is no current anniversary period.", NO_AVAILABLE_BALANCE: "No leave is currently available.", BALANCE_INTEGRITY: "Your balance requires ADMIN review." };
  return <div className="space-y-5"><header className="min-w-0 break-words"><h1 className="text-2xl font-semibold">My Time Off</h1><p className="mt-1 text-sm text-muted-foreground">Annual Leave · {data.employee.fullName}</p></header>
    <Card><CardContent className="space-y-4">
      <div><p className="text-sm text-muted-foreground">Available Balance</p><p className="mt-1 text-3xl font-semibold tabular-nums">{data.issue || !r ? "Unavailable" : !data.employee.active ? "Not usable" : `${r.balance.availableDays} days`}</p></div>
      {data.issue && <p role="alert" className="text-sm text-destructive">{data.issue}</p>}
      {r && <><dl className="grid grid-cols-2 gap-3 text-sm">{[
        ["Regular accrued", r.accrual.accruedDays], ["Effective entitlement", r.balance.effectiveEntitlementDays], ["Approved days", r.balance.approvedDays], ["Pending reserved", r.balance.pendingDays],
        ["Annual limit", r.accrual.annualEntitlementDays], ["Effective grant impact", r.balance.effectiveGrantDays], ["Net deductions", r.balance.netDeductionDays],
      ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 font-medium">{value}</dd></div>)}</dl>
      <dl className="grid gap-3 border-t pt-3 text-sm sm:grid-cols-2">{[
        ["Join Date", r.joinDate ?? "Not set"], ["Eligibility Date", r.eligibility.eligibilityDate ?? "Unavailable"],
        ["Current period", r.period ? `${r.period.periodStart} – ${r.period.periodEnd}` : "Unavailable"], ["Next accrual", r.accrual.nextAccrualDate ?? "None in this period"],
        ["Expiration date", r.expiration?.expirationDate ?? "Unavailable"], ["As of (Asia/Jakarta)", r.evaluationDate],
      ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1">{value}</dd></div>)}</dl>
      {!r.canRequest && <ul className="space-y-1 text-sm text-muted-foreground">{r.requestBlockReasons.map(reason => <li key={reason}>{reasons[reason]}</li>)}</ul>}
      <p className="text-xs text-muted-foreground">Unused leave expires at the anniversary period end. No carry forward; future accrual cannot be requested now.</p></>}
      {r?.canRequest && !data.issue ? <Button className="min-h-11 w-full" asChild><Link prefetch={false} href="/time-off/requests/new">Request Time Off</Link></Button> : <Button className="min-h-11 w-full" disabled>Request Time Off unavailable</Button>}
    </CardContent></Card>
    <section className="space-y-3" aria-labelledby="request-history"><div className="flex flex-wrap items-center justify-between gap-3"><h2 id="request-history" className="text-lg font-semibold">Request History</h2><form action="/time-off" className="flex flex-wrap items-center gap-2"><label className="sr-only" htmlFor="history-status">Request status</label><select id="history-status" name="status" defaultValue={query.status} className="min-h-11 rounded-lg border bg-background px-3 text-sm">{["ALL", "PENDING", "APPROVED", "REJECTED", "CANCELLED"].map(s => <option key={s} value={s}>{s}</option>)}</select><Button type="submit" variant="outline" className="min-h-11">Filter</Button></form></div>
      <p className="text-xs text-muted-foreground">Includes previous anniversary periods. All leave dates are calendar dates in Asia/Jakarta.</p>
      {!data.history.items.length && <Card><CardContent className="text-sm text-muted-foreground">No requests match this status.</CardContent></Card>}
      {data.history.items.map(request => <Card key={request.id}><CardContent className="space-y-3"><RequestSummary request={request} /><Button variant="outline" className="min-h-11 w-full" asChild><Link prefetch={false} href={`/time-off/requests/${request.id}`}>View Details</Link></Button></CardContent></Card>)}
      <Pagination path="/time-off" query={{ status: query.status }} page={data.history.page} pageSize={data.history.pageSize} total={data.history.total} compact />
    </section>
  </div>;
}
