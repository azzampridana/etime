import { timeOffApi } from "@/lib/time-off/api";
import { listTimeOffHistory } from "@/services/time-off-report.service";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return timeOffApi(() => listTimeOffHistory(Object.fromEntries(new URL(request.url).searchParams)));
}
