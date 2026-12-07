import type { EmployeeInformationRecord } from "@/repositories/employee.repository";
import { formatBusinessDate, getBusinessDate } from "@/lib/date-time/event-time";
import { calendarDate, calendarDateFromDatabase, monthlyAnniversary } from "@/lib/time-off/calendar";

const missing = "Not Provided";
function dateOnly(value: Date | null) {
  if (!value) return null;
  try { return calendarDateFromDatabase(value); } catch { return null; }
}
function displayDate(value: Date | null): string {
  const date = dateOnly(value);
  return date ? formatBusinessDate(date) : value ? "Unavailable" : missing;
}
function label(value: string | null): string {
  return value ? value.toLowerCase().replace(/(^|_)([a-z])/g, (_, separator: string, letter: string) => `${separator ? " " : ""}${letter.toUpperCase()}`) : missing;
}
function lengthOfService(row: EmployeeInformationRecord, now: Date): string {
  if (!row.joinDate) return missing;
  const start = dateOnly(row.joinDate);
  const today = calendarDate(getBusinessDate(now));
  const ended = row.employmentStatus === "RESIGNED" || row.employmentStatus === "TERMINATED";
  if (ended && !row.employmentEndDate) return "Unavailable";
  const end = row.employmentEndDate ? dateOnly(row.employmentEndDate) : today;
  if (!start || !end || end < start || start > today || end > today) return "Unavailable";
  const [startYear, startMonth] = start.split("-").map(Number);
  const [endYear, endMonth] = end.split("-").map(Number);
  let months = (endYear - startYear) * 12 + endMonth - startMonth;
  // Anniversary clamps to the last valid day for month-end/leap-day join dates.
  if (monthlyAnniversary(start, months) > end) months -= 1;
  if (months < 1) return "Less than 1 month";
  const years = Math.floor(months / 12), remainder = months % 12;
  return [years ? `${years} year${years === 1 ? "" : "s"}` : "", remainder ? `${remainder} month${remainder === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
}
function workingHours(minutes: number | undefined): string {
  if (minutes === undefined || !Number.isInteger(minutes) || minutes < 0) return missing;
  const hours = Math.floor(minutes / 60), remainder = minutes % 60;
  return `${[hours ? `${hours} hour${hours === 1 ? "" : "s"}` : "", remainder || !hours ? `${remainder} minute${remainder === 1 ? "" : "s"}` : ""].filter(Boolean).join(" ")} / day`;
}
export function toUserInformation(row: EmployeeInformationRecord, now: Date) {
  return {
    fullName: row.fullName, jobTitle: row.jobTitle || missing, employeeNumber: row.employeeNumber || missing,
    employmentStatus: row.employmentStatus, employmentStatusLabel: label(row.employmentStatus),
    personal: [
      { label: "Full Name", value: row.fullName },
      { label: "Place of Birth", value: row.placeOfBirth || missing },
      { label: "Date of Birth", value: displayDate(row.dateOfBirth) },
      { label: "Gender", value: label(row.gender) },
      { label: "Marital Status", value: label(row.maritalStatus) },
      { label: "Email Address", value: row.user?.email || missing },
      { label: "Phone Number", value: row.phoneNumber || missing },
      { label: "Address", value: row.address || missing },
    ],
    employment: [
      { label: "Employee Number", value: row.employeeNumber || missing },
      { label: "Job Title", value: row.jobTitle || missing },
      { label: "Employment Type", value: label(row.employmentType) },
      { label: "Employment Status", value: label(row.employmentStatus) },
      { label: "Join Date", value: displayDate(row.joinDate) },
      { label: "Length of Service", value: lengthOfService(row, now) },
      { label: "Work Schedule", value: row.user?.workSchedule.name || missing },
      { label: "Required Working Hours", value: workingHours(row.user?.workSchedule.requiredWorkMinutes) },
    ],
  };
}
export type UserInformationDto = ReturnType<typeof toUserInformation>;
