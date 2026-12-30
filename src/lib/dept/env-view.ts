import type { EyePeriod } from "@/lib/kpi/dept-eye-types";
import { fiscalYearRange } from "@/lib/kpi/fiscal-year";
import { isOutOfRange, isScheduledDay, meterUsage, pumpRunHours, stats, type MeterUsage } from "./env-calc";
import {
  EQUIPMENT,
  METERS,
  PUMPS,
  type EnvFormData,
  type EnvParam,
  type WaterForm,
  type EnvRecord,
  type EquipmentKey,
  type MeterKey,
  type PriorMeterReadings,
  type PumpKey,
} from "./env-types";

/**
 * Aggregates of the "water" section for the /dept/env dashboard and the
 * Excel export. Pure (no names in, no names out): built from records
 * without staff names. Buckets = days of the selected month (up to the
 * period end) or months of the fiscal year (year view).
 */

export interface QualityPoint {
  day: string;
  slot: number;
  value: number;
  out: boolean;
}

export interface QualityParamView {
  param: EnvParam;
  points: QualityPoint[];
  readings: number;
  outOfRange: number;
  stats: { min: number; max: number; avg: number; n: number } | null;
  /** Days with at least one reading. */
  daysWithReading: number;
  /** Days of the period on the schedule (all days when scheduleDow null). */
  expectedDays: number;
  /** Per bucket: readings / out of range (year view table). */
  buckets: { key: string; readings: number; out: number }[];
}

export interface WastewaterView {
  days: number;
  electricity: number;
  waterUsed: number;
  wastewaterIn: number;
  sludge: number;
  dischargeDays: number;
  noDischargeDays: number;
  equipment: { key: EquipmentKey; label: string; normalDays: number; abnormalDays: number }[];
  /** Sum per chemical name + unit. */
  chemicals: { name: string; unit: string; amount: number; days: number }[];
  /** Days with problems text (the text itself is login only). */
  problemDays: number;
  buckets: { key: string; electricity: number; waterUsed: number; wastewaterIn: number; sludge: number }[];
}

export interface MeterView {
  totals: Record<MeterKey, number>;
  total: number;
  /** Units per bucket per meter (by the day of the reading). */
  buckets: ({ key: string } & Record<MeterKey, number>)[];
  /** Readings that could not be counted / need attention. */
  flags: MeterUsage[];
  /** Readings counted that cover more than one day. */
  spanned: MeterUsage[];
}

export interface PumpView {
  hours: Record<PumpKey, number>;
  runDays: Record<PumpKey, number>;
  buckets: ({ key: string } & Record<PumpKey, number>)[];
  voltage: { pump: PumpKey; phase: 1 | 2 | 3; stats: { min: number; max: number; avg: number; n: number } | null }[];
}

export interface EnvWaterView {
  period: EyePeriod;
  granularity: "day" | "month";
  keys: string[];
  /** Days of the period (start..end). */
  periodDays: number;
  /** Days with each form. */
  formDays: Record<WaterForm, number>;
  quality: QualityParamView[];
  wastewater: WastewaterView;
  meters: MeterView;
  pumps: PumpView;
}

/** Every day "YYYY-MM-DD" from start to end inclusive. */
export function daysBetween(start: string, end: string): string[] {
  const out: string[] = [];
  const d = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (d <= last) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

type ByForm<F extends keyof EnvFormData> = { day: string; data: EnvFormData[F] }[];

function byForm<F extends keyof EnvFormData>(records: EnvRecord[], form: F): ByForm<F> {
  return records.filter((r) => r.form === form).map((r) => ({ day: r.day, data: r.data as EnvFormData[F] }));
}

export function buildEnvWaterView(
  period: EyePeriod,
  params: EnvParam[],
  records: EnvRecord[],
  priorMeters: PriorMeterReadings,
): EnvWaterView {
  const granularity = period.month ? "day" : "month";
  const allDays = daysBetween(period.start, period.end);
  const keys =
    granularity === "day"
      ? allDays
      : fiscalYearRange(period.fiscalYear).months.filter((m) => m <= period.end.slice(0, 7));
  const keyOf = (day: string) => (granularity === "day" ? day : day.slice(0, 7));
  const index = new Map(keys.map((k, i) => [k, i]));
  const inPeriod = records.filter((r) => r.day >= period.start && r.day <= period.end);

  const quality = byForm(inPeriod, "quality");
  const wastewater = byForm(inPeriod, "wastewater");
  const meter = byForm(inPeriod, "meter");
  const pump = byForm(inPeriod, "pump");

  // --- quality
  const qualityView: QualityParamView[] = params.map((p) => {
    const points: QualityPoint[] = [];
    const days = new Set<string>();
    for (const { day, data } of quality) {
      (data.readings[p.code] ?? []).forEach((v, slot) => {
        if (v === null || v === undefined) return;
        points.push({ day, slot, value: v, out: isOutOfRange(p, v) });
        days.add(day);
      });
    }
    const buckets = keys.map((key) => ({ key, readings: 0, out: 0 }));
    for (const pt of points) {
      const b = buckets[index.get(keyOf(pt.day)) ?? -1];
      if (!b) continue;
      b.readings += 1;
      if (pt.out) b.out += 1;
    }
    return {
      param: p,
      points,
      readings: points.length,
      outOfRange: points.filter((x) => x.out).length,
      stats: stats(points.map((x) => x.value)),
      daysWithReading: days.size,
      expectedDays: allDays.filter((d) => isScheduledDay(p, d)).length,
      buckets,
    };
  });

  // --- wastewater
  const wwBuckets = keys.map((key) => ({ key, electricity: 0, waterUsed: 0, wastewaterIn: 0, sludge: 0 }));
  const equipment = EQUIPMENT.map((e) => ({ key: e.key, label: e.label, normalDays: 0, abnormalDays: 0 }));
  const chem = new Map<string, { name: string; unit: string; amount: number; days: number }>();
  let dischargeDays = 0;
  let noDischargeDays = 0;
  let problemDays = 0;
  for (const { day, data } of wastewater) {
    const b = wwBuckets[index.get(keyOf(day)) ?? -1];
    if (b) {
      b.electricity += data.electricity ?? 0;
      b.waterUsed += data.waterUsed ?? 0;
      b.wastewaterIn += data.wastewaterIn ?? 0;
      b.sludge += data.sludge ?? 0;
    }
    if (data.discharge === "yes") dischargeDays += 1;
    if (data.discharge === "no") noDischargeDays += 1;
    if (data.problems) problemDays += 1;
    for (const e of equipment) {
      const s = data.equipment?.[e.key];
      if (s === "normal") e.normalDays += 1;
      if (s === "abnormal") e.abnormalDays += 1;
    }
    for (const c of data.chemicals ?? []) {
      const k = `${c.name.toLowerCase()}|${c.unit.toLowerCase()}`;
      const cur = chem.get(k) ?? { name: c.name, unit: c.unit, amount: 0, days: 0 };
      cur.amount += c.amount ?? 0;
      cur.days += 1;
      chem.set(k, cur);
    }
  }
  for (const b of wwBuckets) {
    b.electricity = round(b.electricity);
    b.waterUsed = round(b.waterUsed);
    b.wastewaterIn = round(b.wastewaterIn);
    b.sludge = round(b.sludge);
  }
  const sum = (f: (b: (typeof wwBuckets)[number]) => number) => round(wwBuckets.reduce((s, b) => s + f(b), 0));

  // --- meters
  const usage = meterUsage(meter, priorMeters);
  const zeroMeters = () => Object.fromEntries(METERS.map((m) => [m.key, 0])) as Record<MeterKey, number>;
  const meterBuckets = keys.map((key) => ({ key, ...zeroMeters() }));
  const meterTotals = zeroMeters();
  for (const u of usage) {
    if (u.units === null) continue;
    const b = meterBuckets[index.get(keyOf(u.day)) ?? -1];
    if (b) b[u.meter] = round(b[u.meter] + u.units, 3);
    meterTotals[u.meter] = round(meterTotals[u.meter] + u.units, 3);
  }

  // --- pumps
  const zeroPumps = () => Object.fromEntries(PUMPS.map((p) => [p.key, 0])) as Record<PumpKey, number>;
  const pumpBuckets = keys.map((key) => ({ key, ...zeroPumps() }));
  const hours = zeroPumps();
  const runDays = zeroPumps();
  for (const { day, data } of pump) {
    for (const p of PUMPS) {
      const e = data.pumps?.[p.key];
      const h = e ? pumpRunHours(e.on, e.off) : null;
      if (h === null) continue;
      const b = pumpBuckets[index.get(keyOf(day)) ?? -1];
      if (b) b[p.key] = round(b[p.key] + h);
      hours[p.key] = round(hours[p.key] + h);
      if (h > 0) runDays[p.key] += 1;
    }
  }
  const voltage = PUMPS.flatMap((p) =>
    ([1, 2, 3] as const).map((phase) => ({
      pump: p.key,
      phase,
      stats: stats(pump.map(({ data }) => data.pumps?.[p.key]?.[`v${phase}`] ?? null)),
    })),
  );

  return {
    period,
    granularity,
    keys,
    periodDays: allDays.length,
    formDays: {
      quality: new Set(quality.map((r) => r.day)).size,
      wastewater: wastewater.length,
      meter: meter.length,
      pump: pump.length,
    },
    quality: qualityView,
    wastewater: {
      days: wastewater.length,
      electricity: sum((b) => b.electricity),
      waterUsed: sum((b) => b.waterUsed),
      wastewaterIn: sum((b) => b.wastewaterIn),
      sludge: sum((b) => b.sludge),
      dischargeDays,
      noDischargeDays,
      equipment,
      chemicals: [...chem.values()]
        .map((c) => ({ ...c, amount: round(c.amount, 3) }))
        .sort((x, y) => x.name.localeCompare(y.name, "th")),
      problemDays,
      buckets: wwBuckets,
    },
    meters: {
      totals: meterTotals,
      total: round(METERS.reduce((s, m) => s + meterTotals[m.key], 0), 3),
      buckets: meterBuckets,
      flags: usage.filter((u) => u.flag === "decrease" || u.flag === "first" || u.flag === "reset"),
      spanned: usage.filter((u) => u.units !== null && u.spanDays > 1),
    },
    pumps: { hours, runDays, buckets: pumpBuckets, voltage },
  };
}
