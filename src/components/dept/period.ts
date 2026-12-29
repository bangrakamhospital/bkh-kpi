import type { EyePeriod } from "@/lib/kpi/dept-eye-types";
import { fiscalYearRange } from "@/lib/kpi/fiscal-year";

/** Date period shown under every card / panel heading of the /dept pages (พ.ศ. short form). */

const dateFmt = new Intl.DateTimeFormat("th-TH", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});
const monthFmt = new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", month: "short", year: "numeric" });

const toDate = (iso: string) => {
  const [y, m, d = 1] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

/** "2026-11" -> "พ.ย. 2569" */
export const monthLabel = (month: string): string => monthFmt.format(toDate(month));

const fiscalYearText = (fiscalYear: number, from: string, to: string) => `ปีงบ ${fiscalYear} (${from} – ${to})`;

/**
 * The period as the loaders used it (`end` = last day covered, capped at
 * today while running):
 *  - finished month: "พ.ย. 2569"
 *  - running month: "1–29 ธ.ค. 2569 (ถึงวันที่มีข้อมูล)"
 *  - fiscal year: "ปีงบ 2570 (1 ต.ค. 2569 – 29 ธ.ค. 2569)"
 */
export function periodLabel(p: EyePeriod): string {
  if (p.month === null) {
    return fiscalYearText(p.fiscalYear, dateFmt.format(toDate(p.start)), dateFmt.format(toDate(p.end)));
  }
  if (p.closed) return monthLabel(p.month);
  const end = dateFmt.format(toDate(p.end));
  const days = p.end.endsWith("-01") ? end : `1–${end}`;
  return `${days} (ถึงวันที่มีข้อมูล)`;
}

/** Fiscal year from 1 Oct up to the end of the period (month-by-month tables). */
export function fiscalYearToDateLabel(p: EyePeriod): string {
  return periodLabel({ ...p, month: null, start: fiscalYearRange(p.fiscalYear).start });
}

/**
 * Period of figures entered per month (expenses): whole months, no day cut.
 * `month` null = from the first month of the fiscal year to `lastMonth`.
 */
export function entryPeriodLabel(fiscalYear: number, month: string | null, lastMonth?: string): string {
  if (month !== null) return monthLabel(month);
  const { months } = fiscalYearRange(fiscalYear);
  const last = lastMonth ?? months[months.length - 1];
  return fiscalYearText(fiscalYear, monthLabel(months[0]), monthLabel(last));
}
