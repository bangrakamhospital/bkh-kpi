import type { EnvParam, MeterData, MeterKey, PriorMeterReadings, Reading } from "./env-types";
import { METERS } from "./env-types";

/**
 * Pure calculations of the environment forms (dashboard, Excel export and
 * the live preview of the entry page use the same functions).
 */

/** Value outside the parameter's normal band (null value = not out). */
export function isOutOfRange(p: Pick<EnvParam, "normalMin" | "normalMax">, v: Reading): boolean {
  if (v === null) return false;
  return (p.normalMin !== null && v < p.normalMin) || (p.normalMax !== null && v > p.normalMax);
}

/** "YYYY-MM-DD" -> ISO weekday (1 = Monday .. 7 = Sunday). */
export function isoWeekday(day: string): number {
  const d = new Date(`${day}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Is a reading expected on this day (schedule null = every day)? */
export function isScheduledDay(p: Pick<EnvParam, "scheduleDow">, day: string): boolean {
  return p.scheduleDow === null || p.scheduleDow.includes(isoWeekday(day));
}

const DOW_SHORT = ["", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส.", "อา."];

/** "ทุกวัน" or "จ. พ. ศ.". */
export function scheduleText(p: Pick<EnvParam, "scheduleDow">): string {
  return p.scheduleDow === null ? "ทุกวัน" : p.scheduleDow.map((d) => DOW_SHORT[d] ?? "").join(" ");
}

/** "0.1–0.2 mg/L", "≤ 0.1", "≥ 2". */
export function normalRangeText(p: Pick<EnvParam, "normalMin" | "normalMax" | "unit">): string {
  const u = p.unit ? ` ${p.unit}` : "";
  if (p.normalMin !== null && p.normalMax !== null) return `${p.normalMin}–${p.normalMax}${u}`;
  if (p.normalMax !== null) return `≤ ${p.normalMax}${u}`;
  if (p.normalMin !== null) return `≥ ${p.normalMin}${u}`;
  return "ไม่กำหนด";
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isTime(v: unknown): v is string {
  return typeof v === "string" && TIME_RE.test(v);
}

/**
 * Run hours from "HH:MM" on / off. Off earlier than on = ran past
 * midnight (+24 h). Missing time -> null. Rounded to 2 decimals.
 */
export function pumpRunHours(on: string | null, off: string | null): number | null {
  if (!isTime(on) || !isTime(off)) return null;
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  let mins = toMin(off) - toMin(on);
  if (mins < 0) mins += 24 * 60;
  return Math.round((mins / 60) * 100) / 100;
}

export type MeterFlag =
  /** no earlier reading to compare with (first reading ever / of the data). */
  | "first"
  /** reading lower than the previous one without the reset mark: not counted, check. */
  | "decrease"
  /** meter replaced / rolled over: usage = the reading itself. */
  | "reset";

export interface MeterUsage {
  day: string;
  meter: MeterKey;
  reading: number;
  /** Units used since the previous reading; null = not computable (see flag). */
  units: number | null;
  /** Days since the previous reading (> 1 = missing days, the units cover them all). */
  spanDays: number;
  flag: MeterFlag | null;
}

const dayDiff = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Units used per meter per reading day: reading − previous reading of the
 * same meter (the previous reading may be days earlier, or `prior` from
 * before the period). Rules:
 *  - reset mark: units = reading (counted from 0 on the new meter)
 *  - lower than previous without the mark: units null, flag "decrease"
 *  - no previous reading at all: units null, flag "first"
 *  - missing days: the whole difference goes to the day of the reading,
 *    `spanDays` tells how many days it covers.
 * `days` must be sorted ascending (one meter form per day).
 */
export function meterUsage(
  days: { day: string; data: MeterData }[],
  prior: PriorMeterReadings,
): MeterUsage[] {
  const out: MeterUsage[] = [];
  for (const { key } of METERS) {
    let prev = prior[key];
    for (const { day, data } of days) {
      const reading = data.readings[key];
      if (reading === null) continue;
      const reset = data.reset[key];
      let units: number | null;
      let flag: MeterFlag | null = null;
      if (reset) {
        units = reading;
        flag = "reset";
      } else if (!prev) {
        units = null;
        flag = "first";
      } else if (reading < prev.reading) {
        units = null;
        flag = "decrease";
      } else {
        units = round3(reading - prev.reading);
      }
      out.push({ day, meter: key, reading, units, spanDays: prev ? Math.max(1, dayDiff(prev.day, day)) : 1, flag });
      prev = { day, reading };
    }
  }
  return out;
}

/** min / max / average of the non-null values (null when none). */
export function stats(values: Reading[]): { min: number; max: number; avg: number; n: number } | null {
  const v = values.filter((x): x is number => x !== null);
  if (v.length === 0) return null;
  const sum = v.reduce((s, x) => s + x, 0);
  return { min: Math.min(...v), max: Math.max(...v), avg: Math.round((sum / v.length) * 1000) / 1000, n: v.length };
}
