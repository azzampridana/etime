import { timeOffApi } from "@/lib/time-off/api";
import { listTimeOffBalances } from "@/services/time-off-admin.service";
export async function GET(request: Request) {
  return timeOffApi(() => listTimeOffBalances(Object.fromEntries(new URL(request.url).searchParams)));
}
