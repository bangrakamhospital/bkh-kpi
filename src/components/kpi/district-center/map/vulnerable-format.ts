import type { VulnerableArea } from "@/lib/kpi/district-vulnerable-items";
import type { ExcelCell } from "../../overview/ExcelDownloadButton";
import { formatNumber, formatPercent } from "../../format";

export type MapMode = "count" | "rate";

export const NO_DATA = "ไม่มีข้อมูล";
export const SUPPRESSED = "ปกปิด";
export const PARTIAL = "บางส่วน";
const NONE = "—";

type Figure = Pick<VulnerableArea, "coverage" | "done">;

/** Hidden by the small-cell rules (not the same as no data). */
export const isSuppressed = (f: Figure): boolean =>
  f.coverage !== "none" && f.done === null;

/** Count as text; undefined = the indicator failed to load. */
export function countText(f: Figure | undefined): string {
  if (!f) return NONE;
  if (f.coverage === "none") return NO_DATA;
  return f.done === null ? SUPPRESSED : formatNumber(f.done);
}

export const targetText = (target: number | null | undefined): string =>
  target === undefined ? NONE : target === null ? SUPPRESSED : formatNumber(target);

export function rateText(a: VulnerableArea | undefined): string {
  if (!a) return NONE;
  if (a.rate !== null) return `${formatPercent(a.rate)}%`;
  if (a.coverage === "none") return NO_DATA;
  return a.done === null ? SUPPRESSED : NONE;
}

/** Same content as the tables: numbers stay numbers, the rest is text. */
export const countExcel = (f: Figure | undefined): ExcelCell =>
  f && f.coverage !== "none" && f.done !== null ? f.done : countText(f);
export const targetExcel = (target: number | null | undefined): ExcelCell =>
  typeof target === "number" ? target : targetText(target);
export const rateExcel = (a: VulnerableArea | undefined): ExcelCell =>
  a && a.rate !== null ? a.rate : rateText(a);

/**
 * Sequential one-hue classes (brand ramp, low to high). The anchor flips
 * in dark mode so that low values recede into the surface in both themes.
 */
export const MAP_CLASSES = [
  {
    fill: "fill-brand-100 dark:fill-brand-900",
    swatch: "bg-brand-100 dark:bg-brand-900",
    text: "text-zinc-950 dark:text-white",
  },
  {
    fill: "fill-brand-300 dark:fill-brand-600",
    swatch: "bg-brand-300 dark:bg-brand-600",
    text: "text-zinc-950 dark:text-white",
  },
  {
    fill: "fill-brand-500 dark:fill-brand-400",
    swatch: "bg-brand-500 dark:bg-brand-400",
    text: "text-zinc-950 dark:text-zinc-950",
  },
  {
    fill: "fill-brand-800 dark:fill-brand-200",
    swatch: "bg-brand-800 dark:bg-brand-200",
    text: "text-white dark:text-zinc-950",
  },
] as const;

/** Text colour on the no-data and suppressed fills. */
export const NEUTRAL_TEXT = "text-zinc-950 dark:text-white";

/** Upper bounds of the equal-width classes, from PUBLISHED values only. */
export function classBounds(values: readonly number[], mode: MapMode): number[] {
  if (values.length === 0) return [];
  const max = Math.max(...values);
  const n = MAP_CLASSES.length;
  if (max === 0) return [0];
  return Array.from({ length: n }, (_, i) =>
    i === n - 1
      ? max
      : mode === "count"
        ? Math.ceil((max * (i + 1)) / n)
        : (max * (i + 1)) / n,
  );
}

export function classIndex(value: number, bounds: readonly number[]): number {
  const i = bounds.findIndex((b) => value <= b);
  return i < 0 ? bounds.length - 1 : i;
}

/** Legend label of class `i`; null when rounding left the class empty. */
export function classLabel(
  i: number,
  bounds: readonly number[],
  mode: MapMode,
): string | null {
  const hi = bounds[i];
  if (mode === "rate") {
    const lo = i === 0 ? "0" : `>${formatPercent(bounds[i - 1])}`;
    return hi === 0 ? "0%" : `${lo}–${formatPercent(hi)}%`;
  }
  const lo = i === 0 ? 0 : bounds[i - 1] + 1;
  if (lo > hi) return null;
  return lo === hi ? formatNumber(hi) : `${formatNumber(lo)}–${formatNumber(hi)}`;
}
