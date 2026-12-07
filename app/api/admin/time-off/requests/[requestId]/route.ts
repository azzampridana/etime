import { timeOffApi } from "@/lib/time-off/api";
import { getAdminTimeOffRequest } from "@/services/time-off-admin-request.service";
export async function GET(_request: Request, context: { params: Promise<{ requestId: string }> }) { return timeOffApi(async () => getAdminTimeOffRequest((await context.params).requestId)); }
