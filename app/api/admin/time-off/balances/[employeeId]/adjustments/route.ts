import { timeOffApi, timeOffBody } from "@/lib/time-off/api";
import { commitTimeOffAdjustment } from "@/services/time-off-admin.service";
export async function POST(request: Request, context: { params: Promise<{ employeeId: string }> }) {
  return timeOffApi(async () => commitTimeOffAdjustment((await context.params).employeeId, await timeOffBody(request)));
}
