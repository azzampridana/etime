import { timeOffApi, timeOffBody } from "@/lib/time-off/api";
import { submitMyTimeOffRequest } from "@/services/time-off-user.service";
export async function POST(request: Request) {
  return timeOffApi(async () => submitMyTimeOffRequest(await timeOffBody(request)), "USER");
}
