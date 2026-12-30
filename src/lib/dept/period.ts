import type { EyePeriod } from "@/lib/kpi/dept-eye-types";
import { daysInMonth, fiscalYearOf, fiscalYearRange, todayIsoDate } from "@/lib/kpi/fiscal-year";

/**
 * Period of a department dashboard (/dept/*) from `?fy=&m=`. Pure module.
 * `?fy=` (default: current fiscal year, minYear..current) and `?m=YYYY-MM`
 * (a month of that year, not in the future; "all" = the whole year;
 * default: the current month for the running year, else the whole year).
 * `end` is capped at today while the period runs.
 */

export type DeptPeriod = EyePeriod;
export type DeptPeriodResult = { ok: true; period: DeptPeriod } | { ok: false; error: string };

type Param = string | string[] | undefined;

export function resolveDeptPeriod(
  fyRaw: Param,
  mRaw: Param,
  minYear: number,
  today = todayIsoDate(),
): DeptPeriodResult {
  const maxYear = fiscalYearOf(today);
  let fiscalYear = maxYear;
  if (fyRaw !== undefined) {
    if (typeof fyRaw !== "string" || !/^\d{4}$/.test(fyRaw)) {
      return { ok: false, error: "รูปแบบปีงบประมาณไม่ถูกต้อง (ตัวอย่าง: ?fy=2570)" };
    }
    fiscalYear = Number(fyRaw);
    if (fiscalYear < minYear || fiscalYear > maxYear) {
      return { ok: false, error: `ปีงบประมาณต้องอยู่ในช่วง ${minYear} ถึง ${maxYear}` };
    }
  }
  const range = fiscalYearRange(fiscalYear);
  const thisMonth = today.slice(0, 7);
  let month: string | null;
  if (mRaw === undefined) {
    month = fiscalYear === maxYear ? thisMonth : null;
  } else if (mRaw === "all") {
    month = null;
  } else if (typeof mRaw === "string" && range.months.includes(mRaw) && mRaw <= thisMonth) {
    month = mRaw;
  } else {
    return { ok: false, error: "เดือนไม่ถูกต้อง (ต้องอยู่ในปีงบประมาณที่เลือกและไม่เกินเดือนปัจจุบัน)" };
  }
  const start = month ? `${month}-01` : range.start;
  const last = month ? `${month}-${String(daysInMonth(month)).padStart(2, "0")}` : range.end;
  const closed = today > last;
  return {
    ok: true,
    period: { fiscalYear, month, start, end: closed ? last : today, closed },
  };
}
