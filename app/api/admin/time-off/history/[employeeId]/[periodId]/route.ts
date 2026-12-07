import { timeOffApi } from "@/lib/time-off/api";
import { getTimeOffPeriodHistory } from "@/services/time-off-report.service";
export const dynamic = "force-dynamic";
export async function GET(request: Request, context: { params: Promise<{ employeeId: string; periodId: string }> }) {
  return timeOffApi(async () => {
    const { employeeId, periodId } = await context.params;
    return getTimeOffPeriodHistory(employeeId, periodId, Object.fromEntries(new URL(request.url).searchParams));
  });
}
