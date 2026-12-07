import { timeOffApi } from "@/lib/time-off/api";
import { getTimeOffBalance } from "@/services/time-off-admin.service";
export async function GET(request: Request, context: { params: Promise<{ employeeId: string }> }) {
  return timeOffApi(async () => getTimeOffBalance((await context.params).employeeId, Number(new URL(request.url).searchParams.get("page") ?? 1)));
}
