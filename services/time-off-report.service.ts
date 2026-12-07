import "server-only";
import { requireAdmin } from "@/lib/authorization/require-user";
import { getBusinessDate } from "@/lib/date-time/event-time";
import { ApplicationError } from "@/lib/errors/application-error";
import { addCalendarDays, calendarDateFromDatabase, monthlyAnniversary } from "@/lib/time-off/calendar";
import { calculateTimeOffBalance } from "@/lib/time-off/engine";
import { calculateEligibility, currentPolicySnapshot, resolveLeavePeriod } from "@/lib/time-off/period";
import * as repository from "@/repositories/time-off.repository";
import { timeOffEmployeeId } from "@/schemas/time-off-admin.schema";
import { timeOffHistorySchema, timeOffOverviewSchema, timeOffPeriodDetailSchema, timeOffPeriodListSchema } from "@/schemas/time-off-report.schema";
import { adjustment, calculate, dateValue, ensureLimits, fail, snapshot } from "@/services/time-off-context";
import { toAdminTimeOffRequest } from "@/mappers/time-off-admin-request.mapper";
import type { TimeOffPeriod } from "@/generated/prisma/client";
import type { TimeOffEngineResult } from "@/types/time-off";
import type { DatabaseTransaction } from "@/lib/db/transaction";

function issue(error: unknown) {
  if (error instanceof ApplicationError && error.code.startsWith("TIME_OFF_")) return error.message;
  throw error;
}
function identity(e: repository.TimeOffEmployeeRecord) {
  return { id: e.id, fullName: e.fullName, employeeNumber: e.employeeNumber, employmentStatus: e.employmentStatus };
}
type EvaluatedPeriod = { id: string; start: string; end: string; result: TimeOffEngineResult | null; issue: string | null };
function evaluatePeriod(employee: repository.TimeOffEmployeeRecord, period: TimeOffPeriod, ledger: repository.TimeOffLedger, date: string, limitIssue: string | null): EvaluatedPeriod {
  const base = { id: period.id, start: calendarDateFromDatabase(period.periodStart), end: calendarDateFromDatabase(period.periodEnd) };
  try {
    if (limitIssue) fail("TIME_OFF_LIMIT", limitIssue);
    const requests = ledger[0].filter(r => r.periodId === period.id);
    if (requests.some(r => r.employeeId !== employee.id)) fail("TIME_OFF_INVALID_LEDGER", "Request ownership does not match the recorded period.");
    const result = calculateTimeOffBalance({ mode: "SNAPSHOT", employeeId: employee.id, joinDate: null,
      evaluationDate: date, isEmployeeActive: employee.employmentStatus === "ACTIVE", periodSnapshot: snapshot(period),
      requests, adjustments: ledger[1].filter(r => r.periodId === period.id).map(adjustment) });
    if (result.balance.integrityIssues.length) return { ...base, result: null, issue: "Negative raw balance requires administrative review. Figures are unavailable." };
    return { ...base, result, issue: null };
  } catch (error) { return { ...base, result: null, issue: issue(error) }; }
}
async function periodLedger(periods: TimeOffPeriod[], tx: DatabaseTransaction) {
  const ledger = await repository.findTimeOffLedger(periods.map(p => p.id), tx);
  let limitIssue: string | null = null;
  try { ensureLimits(periods, ledger); } catch (error) { limitIssue = issue(error); }
  return { ledger, limitIssue };
}

async function overviewEmployees(date: string, tx: DatabaseTransaction) {
  const ids = await repository.findTimeOffPopulation({ search: "", status: "ACTIVE", eligibility: "ALL", page: 1, pageSize: 15 }, tx);
  const expiring: { employee: ReturnType<typeof identity>; result: TimeOffEngineResult; mode: "DERIVED" | "SNAPSHOT" }[] = [];
  const warnings: { employee: ReturnType<typeof identity>; message: string }[] = [];
  if (ids.length > 2000) return { eligible: null, unknownEligibility: null, expiring, warnings, unavailable: "Eligibility and expiring balances unavailable: more than 2,000 active employees. No partial totals are shown." };
  let eligible = 0, unknownEligibility = 0;
  const through = addCalendarDays(date, 30);
  for (let offset = 0; offset < ids.length; offset += 100) {
    const employees = await repository.findTimeOffEmployees(ids.slice(offset, offset + 100).map(r => r.id), tx);
    const currentPeriods = await repository.findCurrentTimeOffPeriods(employees.map(e => e.id), dateValue(date), tx);
    const candidates: repository.TimeOffEmployeeRecord[] = [];
    for (const employee of employees) {
      let joinDate: string | null;
      try {
        joinDate = employee.joinDate ? calendarDateFromDatabase(employee.joinDate) : null;
        // Eligibility is independent of requests, adjustments and available balance.
        if (!joinDate) unknownEligibility += 1;
        else if (calculateEligibility(joinDate, date, currentPolicySnapshot().waitingPeriodMonths).isEligible) eligible += 1;
      } catch (error) {
        unknownEligibility += 1;
        warnings.push({ employee: identity(employee), message: issue(error) });
        continue;
      }
      try {
        if (currentPeriods.length > 200) fail("TIME_OFF_LIMIT", "Current period batch exceeds the safe limit; expiration coverage is unavailable for this employee.");
        const own = currentPeriods.filter(p => p.employeeId === employee.id);
        if (own.length > 1) fail("TIME_OFF_INVALID_PERIOD", "Overlapping current periods require administrative review.");
        const derived = joinDate ? resolveLeavePeriod(joinDate, date) : null;
        const latest = employee.timeOffPeriods[0];
        // Inspect a conflicting stored anchor too; never silently derive around it.
        const end = own[0] ? calendarDateFromDatabase(own[0].periodEnd) : derived?.periodEnd;
        if (end && end >= date && end <= through) candidates.push(employee);
        else if (latest && (calendarDateFromDatabase(latest.startDateSnapshot) !== joinDate || calendarDateFromDatabase(latest.periodStart) > date)) {
          warnings.push({ employee: identity(employee), message: "Persisted period conflicts with the live employment anchor; expiration coverage requires review." });
        }
      } catch (error) { warnings.push({ employee: identity(employee), message: issue(error) }); }
    }
    if (!candidates.length) continue;
    const candidateIds = new Set(candidates.map(e => e.id));
    const periods = currentPeriods.filter(p => candidateIds.has(p.employeeId));
    const { ledger, limitIssue } = await periodLedger(periods, tx);
    for (const employee of candidates) {
      try {
        if (limitIssue) fail("TIME_OFF_LIMIT", limitIssue);
        const calculation = calculate(employee, periods, ledger, date), result = calculation.result;
        if (result.balance.integrityIssues.length) fail("TIME_OFF_INVALID_LEDGER", "Negative raw balance; current unused balance is unavailable.");
        if (result.period && result.periodStatus === "ACTIVE" && result.period.periodEnd <= through && result.balance.availableDays > 0) {
          expiring.push({ employee: identity(employee), result, mode: calculation.input.mode });
        }
      } catch (error) { warnings.push({ employee: identity(employee), message: issue(error) }); }
    }
  }
  expiring.sort((a, b) => (a.result.period?.periodEnd ?? "").localeCompare(b.result.period?.periodEnd ?? "") || a.employee.fullName.localeCompare(b.employee.fullName) || a.employee.id.localeCompare(b.employee.id));
  return { eligible, unknownEligibility, expiring, warnings, unavailable: null };
}

export async function getTimeOffOverview(raw: unknown) {
  await requireAdmin();
  const date = getBusinessDate(new Date()), query = timeOffOverviewSchema.parse(raw), year = query.year ?? Number(date.slice(0, 4));
  const month = `${date.slice(0, 7)}-01`, yearStart = `${year}-01-01`, yearEnd = `${year + 1}-01-01`;
  const instant = (day: string) => new Date(`${day}T00:00:00+07:00`);
  return repository.timeOffRead(async tx => {
    const [counts, months, today, upcoming, employees] = await Promise.all([
      repository.readTimeOffOverviewCounts(dateValue(date), instant(month), instant(monthlyAnniversary(month, 1)), instant(yearStart), instant(yearEnd), tx),
      repository.readApprovedTimeOffMonths(dateValue(yearStart), dateValue(yearEnd), tx),
      repository.readScheduledTimeOff(dateValue(date), dateValue(date), tx),
      repository.readScheduledTimeOff(dateValue(addCalendarDays(date, 1)), dateValue(addCalendarDays(date, 14)), tx),
      overviewEmployees(date, tx),
    ]);
    const scheduled = (data: typeof today) => ({ total: data.total, items: data.items.map(r => ({ ...r, dates: r.dates.map(d => calendarDateFromDatabase(d.leaveDate)) })) });
    return { date, year, counts, months: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, count: months.find(m => m.month === i + 1)?.count ?? 0 })),
      today: scheduled(today), upcoming: scheduled(upcoming), upcomingThrough: addCalendarDays(date, 14),
      employees: { ...employees, expiringTotal: employees.expiring.length, expiring: employees.expiring.slice(0, 20), warningTotal: employees.warnings.length, warnings: employees.warnings.slice(0, 20) } };
  });
}
export async function listTimeOffHistory(raw: unknown) {
  await requireAdmin();
  const query = timeOffHistorySchema.parse(raw), date = getBusinessDate(new Date());
  return repository.timeOffRead(async tx => {
    const data = await repository.listTimeOffHistoryEmployees(query, dateValue(date), tx);
    return { ...data, query, date, items: data.items.map(e => ({ ...e, joinDate: e.joinDate ? calendarDateFromDatabase(e.joinDate) : null })) };
  });
}
export async function getTimeOffEmployeeHistory(rawId: unknown, raw: unknown) {
  await requireAdmin();
  const id = timeOffEmployeeId.parse(rawId), query = timeOffPeriodListSchema.parse(raw), date = getBusinessDate(new Date());
  return repository.timeOffRead(async tx => {
    const employee = await repository.findTimeOffEmployee(id, tx);
    if (!employee) fail("TIME_OFF_NOT_FOUND", "Employee not found.");
    const data = await repository.listRecordedTimeOffPeriods(id, query.page, tx);
    const { ledger, limitIssue } = await periodLedger(data.items, tx);
    return { ...data, date, employee: identity(employee), items: data.items.map(p => evaluatePeriod(employee, p, ledger, date, limitIssue)) };
  });
}
export async function getTimeOffPeriodHistory(rawEmployeeId: unknown, rawPeriodId: unknown, raw: unknown) {
  await requireAdmin();
  const employeeId = timeOffEmployeeId.parse(rawEmployeeId), periodId = timeOffEmployeeId.parse(rawPeriodId);
  const query = timeOffPeriodDetailSchema.parse(raw), date = getBusinessDate(new Date());
  return repository.timeOffRead(async tx => {
    const employee = await repository.findTimeOffEmployee(employeeId, tx);
    const period = await repository.findOwnedTimeOffPeriod(periodId, employeeId, tx);
    if (!employee || !period) fail("TIME_OFF_NOT_FOUND", "Employee period not found.");
    const { ledger, limitIssue } = await periodLedger([period], tx);
    const history = await repository.readTimeOffPeriodHistory(employeeId, periodId, query.requestPage, query.adjustmentPage, tx);
    return { date, employee: identity(employee), period: evaluatePeriod(employee, period, ledger, date, limitIssue),
      policy: { version: period.policyVersion, anchor: calendarDateFromDatabase(period.startDateSnapshot), eligibilityDate: calendarDateFromDatabase(period.eligibilityDate),
        monthlyAccrualDays: period.monthlyAccrualDays, annualEntitlementDays: period.annualEntitlementDays, waitingPeriodMonths: period.waitingPeriodMonths },
      ...history,
      requests: history.requests.map(r => ({ ...toAdminTimeOffRequest(r), documentCount: r._count.documents,
        documents: r.documents.map(d => ({ ...d, generatedAt: d.generatedAt.toISOString() })) })),
      adjustments: history.adjustments.map(a => ({ id: a.id, type: a.adjustmentType, days: a.adjustmentDays, reason: a.reason,
        actor: a.createdBy.name, createdAt: a.createdAt.toISOString(), originalId: a.reversalOfId })) };
  });
}
