import { timeOffApi, timeOffBody } from "@/lib/time-off/api";
import { previewTimeOffAdjustment } from "@/services/time-off-admin.service";
export async function POST(request: Request, context: { params: Promise<{ employeeId: string }> }) {
  return timeOffApi(async () => previewTimeOffAdjustment((await context.params).employeeId, await timeOffBody(request)));
}
