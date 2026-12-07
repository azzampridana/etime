import { ApplicationError } from "@/lib/errors/application-error";

export function timeOffError(code: string, message: string): never {
  throw new ApplicationError(`TIME_OFF_${code}`, message);
}

export function requireInteger(value: number, minimum = 0): number {
  if (!Number.isSafeInteger(value) || value < minimum) {
    timeOffError("INVALID_NUMBER", "Time Off quantities must be safe whole numbers within their allowed range.");
  }
  return value;
}

export function requireIdentifier(value: string): void {
  if (typeof value !== "string" || !value.trim() || value !== value.trim()) {
    timeOffError("INVALID_IDENTIFIER", "A valid Time Off record identifier is required.");
  }
}
