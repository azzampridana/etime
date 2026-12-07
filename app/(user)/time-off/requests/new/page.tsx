import Link from "next/link";
import { getMyTimeOff } from "@/services/time-off-user.service";
import { RequestForm } from "@/components/time-off/request-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
export default async function Page() {
  const data = await getMyTimeOff();
  const r = data?.result;
  return <div className="space-y-4"><Button variant="outline" className="min-h-11" asChild><Link href="/time-off">My Time Off</Link></Button><h1 className="text-xl font-semibold">Request Annual Leave</h1>
    <Card><CardContent>{data && !data.issue && r?.canRequest && r.period ? <RequestForm mode="create" available={r.balance.availableDays} today={r.evaluationDate} periodEnd={r.period.periodEnd} /> : <p className="text-sm text-muted-foreground">{!data ? "No Employee profile is linked. Contact ADMIN." : data.issue ?? "New requests are unavailable. View My Time Off for eligibility and balance details."}</p>}</CardContent></Card>
  </div>;
}
