import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { TimeOffEngineResult } from "@/types/time-off";

const labels: Record<string, string> = { ELIGIBLE: "Eligible", WAITING_PERIOD: "Waiting Period", EMPLOYMENT_NOT_STARTED: "Not Started", JOIN_DATE_REQUIRED: "Missing Join Date" };
export function EligibilityBadge({ result, issue, active }: { result: TimeOffEngineResult | null; issue: string | null; active: boolean }) {
  const label = issue ? "Balance Issue" : !active ? "Inactive" : labels[result?.eligibility.reason ?? "JOIN_DATE_REQUIRED"];
  return <span className={`inline-flex shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${issue ? "bg-destructive/10 text-destructive" : active && result?.eligibility.isEligible ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-muted text-muted-foreground"}`}>{label}</span>;
}
export function BalanceMetrics({ values }: { values: { label: string; value: number | string }[] }) {
  return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{values.map(({ label, value }) => <Card key={label} size="sm"><CardContent><dl><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-xl font-semibold tabular-nums">{value}</dd></dl></CardContent></Card>)}</div>;
}
export function BalanceOverview({ result, active, issue }: { result: TimeOffEngineResult; active: boolean; issue?: string | null }) {
  const b = result.balance;
  return <div className="space-y-4"><BalanceMetrics values={[
    { label: "Regular accrued", value: result.accrual.accruedDays }, { label: "Effective entitlement", value: b.effectiveEntitlementDays },
    { label: "Approved days", value: b.approvedDays }, { label: "Pending reserved days", value: b.pendingDays },
    { label: active ? "Available Balance" : "Historical balance (not usable)", value: issue ? "Unavailable" : b.availableDays }, { label: "Raw balance", value: b.rawAvailableDays },
    { label: "Effective grant impact", value: b.effectiveGrantDays }, { label: "Annual cap", value: result.accrual.annualEntitlementDays },
  ]} /><Card><CardHeader><CardTitle>Entitlement and adjustments</CardTitle></CardHeader><CardContent className="space-y-3 text-sm">
    <label className="block space-y-2">Approved + pending: {b.approvedDays + b.pendingDays} / {b.effectiveEntitlementDays} days
      <progress className="block h-2 w-full accent-primary" max={Math.max(1, b.effectiveEntitlementDays)} value={Math.min(b.approvedDays + b.pendingDays, Math.max(1, b.effectiveEntitlementDays))} />
    </label>
    <div className="grid gap-3 sm:grid-cols-2"><p>Grants: {b.grossGrantDays} gross − {b.reversedGrantDays} reversed = <strong>{b.netGrantDays} net</strong></p><p>Deductions: {b.grossDeductionDays} gross − {b.reversedDeductionDays} reversed = <strong>{b.netDeductionDays} net</strong></p></div>
    <p className="text-muted-foreground">Grants accelerate entitlement within the annual cap. Future accrual is not currently available. No carry forward.</p>
    {!result.eligibility.isEligible && <p className="text-muted-foreground">Accrued entitlement remains locked until eligibility. Ordinary adjustments are unavailable.</p>}
    {!active && <p className="text-muted-foreground">Inactive employees retain historical entitlement; new adjustments and leave requests are unavailable.</p>}
  </CardContent></Card></div>;
}
