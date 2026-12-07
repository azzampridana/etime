import { timeOffApi, timeOffBody } from "@/lib/time-off/api";
import { listAdminTimeOffRequests, submitAdminTimeOffRequest } from "@/services/time-off-admin-request.service";
export async function GET(request: Request) { return timeOffApi(() => listAdminTimeOffRequests(Object.fromEntries(new URL(request.url).searchParams))); }
export async function POST(request: Request) { return timeOffApi(async () => submitAdminTimeOffRequest(await timeOffBody(request))); }
