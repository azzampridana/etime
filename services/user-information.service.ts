import "server-only";
import { requireUser } from "@/lib/authorization/require-user";
import { ApplicationError } from "@/lib/errors/application-error";
import { findEmployeeInformationByUserId } from "@/repositories/employee.repository";
import { toUserInformation } from "@/mappers/user-information.mapper";

export async function getMyUserInformation() {
  const user = await requireUser();
  if (user.role !== "USER") throw new ApplicationError("FORBIDDEN", "Employee access required.");
  const employee = await findEmployeeInformationByUserId(user.id);
  return employee ? toUserInformation(employee, new Date()) : null;
}
