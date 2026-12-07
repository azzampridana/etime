import { timeOffApi } from "@/lib/time-off/api";
import { getTimeOffEmployeeHistory } from "@/services/time-off-report.service";
export const dynamic = "force-dynamic";
export async function GET(request: Request, context: { params: Promise<{ employeeId: string }> }) {
  return timeOffApi(async () => getTimeOffEmployeeHistory((await context.params).employeeId, Object.fromEntries(new URL(request.url).searchParams)));
}
