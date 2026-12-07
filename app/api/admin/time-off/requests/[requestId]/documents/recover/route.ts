import { timeOffApi, timeOffBody } from "@/lib/time-off/api";
import { recoverLeaveDocument } from "@/services/time-off-document.service";
export async function POST(request: Request, context: { params: Promise<{ requestId: string }> }) {
  return timeOffApi(async () => recoverLeaveDocument((await context.params).requestId, await timeOffBody(request)));
}
