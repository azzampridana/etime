import "server-only";
import { requireUser } from "@/lib/authorization/require-user";
import { ApplicationError } from "@/lib/errors/application-error";

export async function requireTimeOffUser() {
  const actor = await requireUser();
  if (actor.role !== "USER") throw new ApplicationError("FORBIDDEN", "Time Off self-service requires a USER account.");
  return actor;
}
