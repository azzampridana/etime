import { timeOffApi, timeOffBody } from "@/lib/time-off/api";
import { cancelMyTimeOffRequest } from "@/services/time-off-user.service";
export async function POST(request: Request, context: { params: Promise<{ requestId: string }> }) {
  return timeOffApi(async () => cancelMyTimeOffRequest((await context.params).requestId, await timeOffBody(request)), "USER");
}
