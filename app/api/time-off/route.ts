import { timeOffApi } from "@/lib/time-off/api";
import { getMyTimeOff } from "@/services/time-off-user.service";
export async function GET(request: Request) {
  return timeOffApi(() => getMyTimeOff(Object.fromEntries(new URL(request.url).searchParams)), "USER");
}
