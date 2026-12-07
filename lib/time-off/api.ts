import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { requireAdmin } from "@/lib/authorization/require-user";
import { ApplicationError } from "@/lib/errors/application-error";
import { checkMutationOrigin } from "@/lib/security/mutation-origin";
import { requireTimeOffUser } from "@/lib/time-off/user-access";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
export async function timeOffApi(operation: () => Promise<unknown>, audience: "ADMIN" | "USER" = "ADMIN") {
  try {
    if (audience === "ADMIN") await requireAdmin(); else await requireTimeOffUser();
    const result = await operation();
    return result instanceof Response ? result : Response.json({ success: true, data: result }, { headers });
  } catch (error) {
    let status = 500, code = "UNKNOWN_OUTCOME", message = "Outcome unknown. Reload and inspect balance and history before retrying.";
    if (error instanceof z.ZodError) { status = 400; code = "VALIDATION"; message = audience === "USER" ? "Check the number of days, selected dates, required reason and request version." : "Check employee, whole days, reason and preview version."; }
    if (error instanceof ApplicationError) {
      const statuses: Record<string, number> = { UNAUTHENTICATED: 401, FORBIDDEN: 403, TIME_OFF_CROSS_SITE: 403, TIME_OFF_NOT_FOUND: 404, TIME_OFF_CONFLICT: 409 };
      if (statuses[error.code] || error.code.startsWith("TIME_OFF_")) {
        status = statuses[error.code] ?? 400; code = error.code; message = error.message;
      }
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034", "P2003"].includes(error.code)) {
      status = 409; code = "TIME_OFF_CONFLICT"; message = "Conflicting change. Reload balance and history before submitting a new preview.";
    }
    return Response.json({ success: false, code, message }, { status, headers });
  }
}
export async function timeOffBody(request: Request): Promise<unknown> {
  const failure = checkMutationOrigin(request);
  if (failure) throw new ApplicationError("TIME_OFF_CROSS_SITE", failure === "configuration" ? "Origin configuration requires administrator review." : "Cross-site Time Off changes are not permitted.");
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") throw new ApplicationError("TIME_OFF_INVALID", "Send an application/json body.");
  try { return await request.json(); } catch { throw new ApplicationError("TIME_OFF_INVALID", "Invalid JSON body."); }
}
