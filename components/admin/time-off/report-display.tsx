import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BalanceMetrics } from "@/components/admin/time-off/balance-display";
import type { TimeOffEngineResult } from "@/types/time-off";

export function ReportSection({ title, children }: { title: string; children: ReactNode }) {
  return <Card className="min-w-0"><CardHeader><CardTitle className="break-words"><h2>{title}</h2></CardTitle></CardHeader><CardContent className="min-w-0 space-y-3 text-sm">{children}</CardContent></Card>;
}
export function ReportLink({ href, children }: { href: string; children: ReactNode }) {
  return <Button asChild variant="outline" className="h-auto min-h-11 max-w-full whitespace-normal text-center"><Link href={href}>{children}</Link></Button>;
}
export function HistoryNotice({ date }: { date: string }) {
  return <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">Evaluated {date} WIB using currently recorded transactions, not a reconstruction of balances at a past timestamp. Persisted periods do not prove complete pre-adoption leave usage. Missing periods are Not Recorded; no unused or expired entitlement is inferred.</p>;
}
export function PeriodFigures({ result, issue }: { result: TimeOffEngineResult | null; issue: string | null }) {
  if (!result || issue) return <p role="status" className="text-sm text-destructive">Unavailable: {issue ?? "Period calculation is unavailable."}</p>;
  const b = result.balance;
  return <div className="space-y-3"><BalanceMetrics values={[
    { label: "Regular accrued days", value: result.accrual.accruedDays },
    { label: "Effective entitlement", value: b.effectiveEntitlementDays },
    { label: "Approved days", value: b.approvedDays }, { label: "Pending reserved days", value: b.pendingDays },
    { label: "Available days in period", value: b.availableDays },
    { label: "Final expired days", value: result.periodStatus !== "EXPIRED" ? "Not expired" : result.expiration?.finalExpiredDays ?? "Undetermined" },
  ]} /><p className="text-sm text-muted-foreground">Net grants: {b.netGrantDays}; net deductions: {b.netDeductionDays}. {result.expiration?.hasUnresolvedPending ? "Unresolved Pending prevents a definitive expired balance." : "Expired entitlement cannot be used or carried forward."}</p></div>;
}
// Independent history pagers preserve each other's position without changing the shared pager contract.
export function PeriodHistoryPager({ path, label, field, page, total, query }: {
  path: string; label: string; field: "requestPage" | "adjustmentPage"; page: number; total: number;
  query: { requestPage: number; adjustmentPage: number };
}) {
  const pages = Math.max(1, Math.ceil(total / 15));
  const href = (next: number) => `${path}?${new URLSearchParams({ requestPage: String(query.requestPage), adjustmentPage: String(query.adjustmentPage), [field]: String(next) })}`;
  return <nav aria-label={`${label} pagination`} className="flex flex-wrap items-center justify-between gap-3 text-sm"><p>{total} records · Page {page} / {pages}</p><div className="flex gap-2">{page > 1 && <ReportLink href={href(page - 1)}>Previous</ReportLink>}{page < pages && <ReportLink href={href(page + 1)}>Next</ReportLink>}</div></nav>;
}
