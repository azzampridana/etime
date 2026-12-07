import { timeOffApi } from "@/lib/time-off/api";
import { getTimeOffEmployeeOptions } from "@/services/time-off-admin-request.service";
export async function GET(request: Request) { return timeOffApi(() => getTimeOffEmployeeOptions(new URL(request.url).searchParams.get("search") ?? "")); }
