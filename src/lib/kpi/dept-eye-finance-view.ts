/**
 * Finance view of /dept/eye for one period, computed from the fiscal-year
 * finance model (getEyeFinance) and the expense month totals. Pure module
 * (no server-only): the page (EyeFinanceSection) and the Excel export
 * (/api/dept/eye/export) both use it, so the file shows exactly the page's
 * figures. Login only: callers must check the session first.
 * Definitions: docs/kpi/dept-eye.md.
 */
import type { DeptExpenseMonthTotal } from "@/lib/dept/expense-types";
import type {
  EyeFinance,
  EyeFinanceBucket,
  EyePeriod,
  EyeWardMoney,
  EyeWardType,
} from "@/lib/kpi/dept-eye-types";

export const EYE_WARD_TYPES: readonly EyeWardType[] = ["CATARACT", "PTERYGIUM", "OTHER"];

export const WARD_LABELS: Record<EyeWardType, string> = {
  CATARACT: "ผ่าตัดต้อกระจก",
  PTERYGIUM: "ผ่าตัดต้อเนื้อ",
  OTHER: "หอผู้ป่วยตา อื่นๆ / ยังไม่ลงรหัส",
};

export interface FinanceTotals {
  opdBaht: number;
  ward: Record<EyeWardType, EyeWardMoney>;
  revenueBaht: number;
  /** null = expenses not available (ERP database not configured / error). */
  expenseBaht: number | null;
}

export interface MonthMoneyRow {
  month: string;
  opdBaht: number;
  cataractBaht: number;
  pterygiumBaht: number;
  otherWardBaht: number;
  revenueBaht: number;
  expenseBaht: number | null;
}

export interface EyeFinanceView {
  /** "YYYY-MM" of the period end (later months = advance expense lines). */
  lastMonth: string;
  totals: FinanceTotals;
  /** Eye-ward revenue per discharge day (month view) or month (year view). */
  surgeryBuckets: EyeFinanceBucket[];
  granularity: "day" | "month";
  /** Fiscal year to the period end. */
  monthRows: MonthMoneyRow[];
  /** Eye-ward admissions of the period / without an operation code. */
  coding: { admissions: number; withoutCode: number };
}

export function sumWard(buckets: readonly EyeFinanceBucket[], t: EyeWardType): EyeWardMoney {
  const z: EyeWardMoney = {
    admissions: 0,
    baht: 0,
    procedureBaht: 0,
    deviceBaht: 0,
    drugBaht: 0,
    roomBaht: 0,
    otherBaht: 0,
  };
  for (const b of buckets) {
    const w = b.ward[t];
    z.admissions += w.admissions;
    z.baht += w.baht;
    z.procedureBaht += w.procedureBaht;
    z.deviceBaht += w.deviceBaht;
    z.drugBaht += w.drugBaht;
    z.roomBaht += w.roomBaht;
    z.otherBaht += w.otherBaht;
  }
  return z;
}

/** Sum of the three eye-ward types (the "รวมหอผู้ป่วยตา" row). */
export function sumWardTypes(ward: Record<EyeWardType, EyeWardMoney>): EyeWardMoney {
  return EYE_WARD_TYPES.reduce<EyeWardMoney>(
    (a, t) => {
      const w = ward[t];
      return {
        admissions: a.admissions + w.admissions,
        baht: a.baht + w.baht,
        procedureBaht: a.procedureBaht + w.procedureBaht,
        deviceBaht: a.deviceBaht + w.deviceBaht,
        drugBaht: a.drugBaht + w.drugBaht,
        roomBaht: a.roomBaht + w.roomBaht,
        otherBaht: a.otherBaht + w.otherBaht,
      };
    },
    { admissions: 0, baht: 0, procedureBaht: 0, deviceBaht: 0, drugBaht: 0, roomBaht: 0, otherBaht: 0 },
  );
}

/** Total row of the monthly table (expense null if any month is null). */
export function sumMonthRows(rows: readonly MonthMoneyRow[]): MonthMoneyRow {
  return rows.reduce<MonthMoneyRow>(
    (a, r) => ({
      month: "",
      opdBaht: a.opdBaht + r.opdBaht,
      cataractBaht: a.cataractBaht + r.cataractBaht,
      pterygiumBaht: a.pterygiumBaht + r.pterygiumBaht,
      otherWardBaht: a.otherWardBaht + r.otherWardBaht,
      revenueBaht: a.revenueBaht + r.revenueBaht,
      expenseBaht: a.expenseBaht === null || r.expenseBaht === null ? null : a.expenseBaht + r.expenseBaht,
    }),
    { month: "", opdBaht: 0, cataractBaht: 0, pterygiumBaht: 0, otherWardBaht: 0, revenueBaht: 0, expenseBaht: 0 },
  );
}

/** Day buckets of the selected month (every day up to the period end). */
function dayBuckets(fin: EyeFinance, period: EyePeriod): EyeFinanceBucket[] {
  const byDay = new Map(fin.days.map((d) => [d.key, d]));
  const lastDay = Number(period.end.slice(8, 10));
  return Array.from({ length: lastDay }, (_, i) => {
    const key = `${period.month}-${String(i + 1).padStart(2, "0")}`;
    return (
      byDay.get(key) ?? {
        key,
        opdVisits: 0,
        opdBaht: 0,
        ward: {
          CATARACT: sumWard([], "CATARACT"),
          PTERYGIUM: sumWard([], "PTERYGIUM"),
          OTHER: sumWard([], "OTHER"),
        },
        revenueBaht: 0,
      }
    );
  });
}

/**
 * Figures of the finance part for the period. `expenses` null = expense
 * totals not available (no expense / net figures are shown).
 */
export function buildEyeFinanceView(
  fin: EyeFinance,
  expenses: readonly DeptExpenseMonthTotal[] | null,
  period: EyePeriod,
): EyeFinanceView {
  const expenseOf = (month: string): number | null =>
    expenses ? (expenses.find((e) => e.month === month)?.baht ?? 0) : null;

  const lastMonth = period.end.slice(0, 7);
  const fyMonths = fin.months.filter((m) => m.key <= lastMonth);
  const selected = period.month ? fin.months.filter((m) => m.key === period.month) : fyMonths;
  const ward = Object.fromEntries(EYE_WARD_TYPES.map((t) => [t, sumWard(selected, t)])) as Record<
    EyeWardType,
    EyeWardMoney
  >;
  const opdBaht = selected.reduce((s, m) => s + m.opdBaht, 0);
  const expenseBaht = expenses ? selected.reduce((s, m) => s + (expenseOf(m.key) ?? 0), 0) : null;

  const monthRows: MonthMoneyRow[] = fyMonths.map((m) => ({
    month: m.key,
    opdBaht: m.opdBaht,
    cataractBaht: m.ward.CATARACT.baht,
    pterygiumBaht: m.ward.PTERYGIUM.baht,
    otherWardBaht: m.ward.OTHER.baht,
    revenueBaht: m.revenueBaht,
    expenseBaht: expenseOf(m.key),
  }));

  const codingRows = fin.wardCoding.filter((r) =>
    period.month ? r.month === period.month : r.month <= lastMonth,
  );

  return {
    lastMonth,
    totals: {
      opdBaht,
      ward,
      revenueBaht: opdBaht + EYE_WARD_TYPES.reduce((s, t) => s + ward[t].baht, 0),
      expenseBaht,
    },
    surgeryBuckets: period.month ? dayBuckets(fin, period) : fyMonths,
    granularity: period.month ? "day" : "month",
    monthRows,
    coding: {
      admissions: codingRows.reduce((s, r) => s + r.admissions, 0),
      withoutCode: codingRows.reduce((s, r) => s + r.withoutCode, 0),
    },
  };
}
