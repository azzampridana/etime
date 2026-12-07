import { timeOffApi, timeOffBody } from "@/lib/time-off/api";
import { decideAdminTimeOffRequest } from "@/services/time-off-admin-request.service";
export async function POST(request: Request, context: { params: Promise<{ requestId: string }> }) { return timeOffApi(async () => decideAdminTimeOffRequest((await context.params).requestId, await timeOffBody(request))); }
