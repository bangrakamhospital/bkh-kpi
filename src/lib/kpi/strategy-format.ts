/**
 * Formatting / parsing helpers for the strategy & HA dataset.
 * Logic mirrors the original standalone dashboard.
 */
import {
  HA_VISIBLE_YEARS,
  type Cell,
  type FiscalYear,
  type HaItem,
  type KpiYear,
  type StrategyDashboardData,
} from "@/lib/kpi/strategy-types";

const NON_NUMERIC = new Set(["NA", "N/A", "-", "ผ่าน", "ไม่ผ่าน", "ไม่พบ"]);
const cellFormat = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });

/** Typo in the source sheet ("ุ60%"). */
function cleanTarget(target: string): string {
  return target.replace("ุ60%", "60%");
}

/**
 * Numeric value of a cell for charting, or null. Ratios ("44/267"),
 * times ("1:30") and status words are not plotted; a leading number with
 * a note ("0.38 (8 ราย)") is.
 */
export function parseNum(v: Cell | null): number | null {
  if (typeof v === "number") return v;
  if (v === null) return null;
  const s = v.trim();
  if (!s || NON_NUMERIC.has(s)) return null;
  if (/^\d[\d,]*\s*\/\s*\d/.test(s) || s.includes(":")) return null;
  const m = s.replace(/,/g, "").match(/^-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
}

/** Display text of a cell: "—" for empty, numbers in th-TH (max 2 decimals). */
export function fmtCell(v: Cell | null): string {
  if (v === "" || v === null) return "—";
  if (typeof v === "number") return cellFormat.format(v);
  return String(v);
}

/**
 * Display text of a target. A decimal target such as "0.8" is shown as
 * "80% (0.8)" when the results are clearly percentages.
 */
export function fmtTarget(target: string, vals: (Cell | null)[]): string {
  if (!target || target === "-") return "—";
  const clean = cleanTarget(String(target)).trim();
  const num = Number(clean);
  if (!Number.isNaN(num) && num > 0 && num <= 1 && !clean.includes("%")) {
    const nums = vals.map(parseNum).filter((n): n is number => n !== null);
    const maxVal = Math.max(...nums, 0);
    if (maxVal > 1.5 && num < 1) return `${(num * 100).toFixed(0)}% (${clean})`;
  }
  return clean;
}

/**
 * Y value of the target line for a chart, or null when the target has no
 * number. Decimal targets are scaled ×100 when the series is in percent.
 */
export function parseTargetLine(target: string, series: (number | null)[]): number | null {
  if (!target) return null;
  const clean = cleanTarget(String(target)).replace(/,/g, "");
  const m = clean.match(/-?\d+(\.\d+)?/);
  if (!m) return null;
  let num = parseFloat(m[0]);
  const nums = series.filter((n): n is number => n !== null);
  const maxVal = nums.length ? Math.max(...nums) : 0;
  if (num > 0 && num <= 1 && !clean.includes("%") && maxVal > 2) num *= 100;
  return num;
}

/** Value of an HA indicator in a fiscal year ("" when the year has no value). */
export function haCell(item: HaItem, year: FiscalYear): Cell {
  return item.values[year] ?? "";
}

/** True when an HA indicator has a reported result in `year` (not empty / NA). */
export function hasHaValue(item: HaItem, year: FiscalYear): boolean {
  const v = haCell(item, year);
  return v !== "" && v !== "NA" && v !== "N/A";
}

/** The HA years shown in tables, charts and cards: the last HA_VISIBLE_YEARS, ascending. */
export function visibleHaYears(data: Pick<StrategyDashboardData, "haYears">): FiscalYear[] {
  return data.haYears.slice(-HA_VISIBLE_YEARS);
}

/** "2565–2569" (first–last), a single year, or "" for none. */
export function yearRange(years: readonly FiscalYear[]): string {
  if (!years.length) return "";
  const first = years[0];
  const last = years[years.length - 1];
  return first === last ? first : `${first}–${last}`;
}

/** "69" from "2569". */
export function shortYear(year: FiscalYear): string {
  return year.slice(-2);
}

/** Latest (L) and previous (P) KPI fiscal years of the dataset. */
export function kpiYearPair(data: Pick<StrategyDashboardData, "kpiYears">): {
  latest: KpiYear | null;
  previous: KpiYear | null;
} {
  const n = data.kpiYears.length;
  return {
    latest: n ? data.kpiYears[n - 1] : null,
    previous: n > 1 ? data.kpiYears[n - 2] : null,
  };
}
