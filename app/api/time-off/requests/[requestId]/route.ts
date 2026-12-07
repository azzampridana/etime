import { timeOffApi } from "@/lib/time-off/api";
import { getMyTimeOffRequest } from "@/services/time-off-user.service";
export async function GET(_request: Request, context: { params: Promise<{ requestId: string }> }) {
  return timeOffApi(async () => getMyTimeOffRequest((await context.params).requestId), "USER");
}
