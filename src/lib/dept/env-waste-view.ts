import type { EyePeriod } from "@/lib/kpi/dept-eye-types";
import { fiscalYearRange } from "@/lib/kpi/fiscal-year";
import { isoWeekday } from "./env-calc";
import type { EnvRecord } from "./env-types";
import {
  PCU_COLLECTION_DOW,
  SITE_TYPES,
  SPLIT_PARTS,
  type InfectiousUnitValue,
  type SiteType,
  type SplitPart,
  type WasteDisposalPublic,
  type WasteFormData,
  type WasteItem,
  type WasteUnit,
} from "./env-waste-types";
import { daysBetween } from "./env-view";

/**
 * Aggregates of the "waste" section of /dept/env (dashboard, Excel, entry
 * page). Pure: built from records WITHOUT staff names and from the public
 * part of the disposal register (day + kg). Per-site amounts are computed
 * here too but rendered for logged-in users only (site names are entered
 * on the server, not public); the public view shows totals per site type.
 *
 * Definitions (docs/kpi/dept-env.md):
 *  - blank = not counted (not 0); every sum is over the values entered
 *  - infectious weighed = hospital units (form infectious) + external
 *    sites (form pcu); disposal gap = disposed (register) − weighed
 */

const round = (n: number, digits = 3) => Math.round(n * 10 ** digits) / 10 ** digits;

/** kg of one hospital unit (sum of the parts entered). */
export function unitKg(v: InfectiousUnitValue | undefined): number {
  if (!v) return 0;
  return round((v.flesh ?? 0) + (v.needle ?? 0) + (v.glass ?? 0) + (v.total ?? 0));
}

export const generalKg = (d: WasteFormData["general"]) => round((d.morning ?? 0) + (d.afternoon ?? 0));
export const infectiousKg = (d: WasteFormData["infectious"]) =>
  round(Object.values(d.units ?? {}).reduce((s, v) => s + unitKg(v), 0));
export const pcuKg = (d: WasteFormData["pcu"]) => round(Object.values(d.sites ?? {}).reduce((s, v) => s + v, 0));

export const isCollectionDay = (day: string) => isoWeekday(day) === PCU_COLLECTION_DOW;

type ByForm<F extends keyof WasteFormData> = { day: string; data: WasteFormData[F] }[];

function byForm<F extends keyof WasteFormData>(records: EnvRecord[], form: F): ByForm<F> {
  return records
    .filter((r) => r.section === "waste" && r.form === form)
    .map((r) => ({ day: r.day, data: r.data as unknown as WasteFormData[F] }));
}

export interface WasteBucket {
  key: string;
  generalMorning: number;
  generalAfternoon: number;
  infectiousHospital: number;
  infectiousExternal: number;
  /** Hazardous items measured in kg (pieces / lamps are not added). */
  hazardKg: number;
  disposed: number;
  disposals: number;
}

export interface UnitTotal {
  item: WasteItem;
  kg: number;
  parts: Record<SplitPart, number>;
  days: number;
}

export interface HazardTotal {
  /** Item (null for a spare column). */
  item: WasteItem | null;
  label: string;
  unit: WasteUnit | string;
  amount: number;
  days: number;
}

export interface SiteTotal {
  item: WasteItem;
  kg: number;
  rounds: number;
}

export interface EnvWasteView {
  period: EyePeriod;
  granularity: "day" | "month";
  keys: string[];
  periodDays: number;
  /** Days with each daily form. */
  formDays: Record<keyof WasteFormData, number>;
  /** Tuesdays of the period / Tuesdays with a pcu record. */
  collectionDays: number;
  collectionDaysRecorded: number;
  /** pcu records entered on another weekday. */
  offDayCollections: string[];
  general: { kg: number; morning: number; afternoon: number; days: number; avgPerDay: number | null };
  infectious: {
    hospitalKg: number;
    externalKg: number;
    weighedKg: number;
    units: UnitTotal[];
    parts: Record<SplitPart, number>;
    /** External kg per site type (public). */
    siteTypes: { type: SiteType; kg: number }[];
    /** Per site (login only on the page). */
    sites: SiteTotal[];
  };
  hazard: { items: HazardTotal[]; kgTotal: number; days: number };
  disposal: {
    kg: number;
    count: number;
    /** disposed − weighed (kg); null when nothing was weighed and nothing disposed. */
    gapKg: number | null;
    /** gap / weighed (%), null when weighed = 0. */
    gapPct: number | null;
  };
  buckets: WasteBucket[];
}

const zeroParts = (): Record<SplitPart, number> => ({ flesh: 0, needle: 0, glass: 0 });

/** Items of one kind by code (active and inactive: old records may use inactive ones). */
function itemIndex(items: WasteItem[], kind: WasteItem["kind"]) {
  return new Map(items.filter((i) => i.kind === kind).map((i) => [i.code, i]));
}

export function gapOf(disposed: number, weighed: number): { gapKg: number | null; gapPct: number | null } {
  if (disposed === 0 && weighed === 0) return { gapKg: null, gapPct: null };
  const gapKg = round(disposed - weighed);
  return { gapKg, gapPct: weighed > 0 ? Math.round((gapKg / weighed) * 1000) / 10 : null };
}

export function buildEnvWasteView(
  period: EyePeriod,
  items: WasteItem[],
  records: EnvRecord[],
  disposals: WasteDisposalPublic[],
): EnvWasteView {
  const granularity = period.month ? "day" : "month";
  const allDays = daysBetween(period.start, period.end);
  const keys =
    granularity === "day"
      ? allDays
      : fiscalYearRange(period.fiscalYear).months.filter((m) => m <= period.end.slice(0, 7));
  const keyOf = (day: string) => (granularity === "day" ? day : day.slice(0, 7));
  const index = new Map(keys.map((k, i) => [k, i]));
  const inPeriod = records.filter((r) => r.day >= period.start && r.day <= period.end);
  const buckets: WasteBucket[] = keys.map((key) => ({
    key,
    generalMorning: 0,
    generalAfternoon: 0,
    infectiousHospital: 0,
    infectiousExternal: 0,
    hazardKg: 0,
    disposed: 0,
    disposals: 0,
  }));
  const bucket = (day: string) => buckets[index.get(keyOf(day)) ?? -1];

  const general = byForm(inPeriod, "general");
  const infectious = byForm(inPeriod, "infectious");
  const hazard = byForm(inPeriod, "hazard");
  const pcu = byForm(inPeriod, "pcu");

  // --- general
  let morning = 0;
  let afternoon = 0;
  for (const { day, data } of general) {
    morning += data.morning ?? 0;
    afternoon += data.afternoon ?? 0;
    const b = bucket(day);
    if (b) {
      b.generalMorning += data.morning ?? 0;
      b.generalAfternoon += data.afternoon ?? 0;
    }
  }
  const generalDays = general.filter(({ data }) => data.morning !== null || data.afternoon !== null).length;

  // --- infectious (hospital units)
  const units = itemIndex(items, "unit");
  const unitTotals = new Map<string, UnitTotal>();
  const parts = zeroParts();
  let hospitalKg = 0;
  for (const { day, data } of infectious) {
    for (const [code, v] of Object.entries(data.units ?? {})) {
      const item = units.get(code);
      if (!item) continue;
      const kg = unitKg(v);
      const t = unitTotals.get(code) ?? { item, kg: 0, parts: zeroParts(), days: 0 };
      t.kg += kg;
      t.days += 1;
      for (const p of SPLIT_PARTS) {
        t.parts[p.key] += v[p.key] ?? 0;
        parts[p.key] += v[p.key] ?? 0;
      }
      unitTotals.set(code, t);
      hospitalKg += kg;
      const b = bucket(day);
      if (b) b.infectiousHospital += kg;
    }
  }
  const unitList = [...units.values()]
    .filter((i) => i.active || unitTotals.has(i.code))
    .map((item) => {
      const t = unitTotals.get(item.code) ?? { item, kg: 0, parts: zeroParts(), days: 0 };
      return {
        ...t,
        kg: round(t.kg),
        parts: { flesh: round(t.parts.flesh), needle: round(t.parts.needle), glass: round(t.parts.glass) },
      };
    });

  // --- external sites (Tuesday round)
  const sites = itemIndex(items, "site");
  const siteTotals = new Map<string, SiteTotal>();
  const typeKg = new Map<SiteType, number>();
  let externalKg = 0;
  for (const { day, data } of pcu) {
    for (const [code, kg] of Object.entries(data.sites ?? {})) {
      const item = sites.get(code);
      if (!item) continue;
      const t = siteTotals.get(code) ?? { item, kg: 0, rounds: 0 };
      t.kg += kg;
      t.rounds += 1;
      siteTotals.set(code, t);
      const type = item.siteType ?? "other";
      typeKg.set(type, (typeKg.get(type) ?? 0) + kg);
      externalKg += kg;
      const b = bucket(day);
      if (b) b.infectiousExternal += kg;
    }
  }
  const siteList = [...sites.values()]
    .filter((i) => i.active || siteTotals.has(i.code))
    .map((item) => {
      const t = siteTotals.get(item.code) ?? { item, kg: 0, rounds: 0 };
      return { ...t, kg: round(t.kg) };
    });
  const tuesdays = allDays.filter(isCollectionDay);
  const pcuDays = new Set(pcu.map((r) => r.day));

  // --- hazard
  const hazardItems = itemIndex(items, "hazard");
  const hazardTotals = new Map<string, HazardTotal>();
  let hazardKg = 0;
  const addHazard = (key: string, t: Omit<HazardTotal, "amount" | "days">, amount: number, day: string) => {
    const cur = hazardTotals.get(key) ?? { ...t, amount: 0, days: 0 };
    cur.amount += amount;
    cur.days += 1;
    hazardTotals.set(key, cur);
    if (t.unit === "kg") {
      hazardKg += amount;
      const b = bucket(day);
      if (b) b.hazardKg += amount;
    }
  };
  for (const { day, data } of hazard) {
    for (const [code, amount] of Object.entries(data.items ?? {})) {
      const item = hazardItems.get(code);
      if (!item) continue;
      addHazard(`item:${code}`, { item, label: item.label, unit: item.unit }, amount, day);
    }
    for (const x of data.extra ?? []) {
      if (x.amount === null) continue;
      const unit = x.unit.trim();
      const kgUnit = /^(kg|กก\.?|กิโลกรัม)$/i.test(unit);
      addHazard(
        `extra:${x.label.toLowerCase()}|${kgUnit ? "kg" : unit.toLowerCase()}`,
        { item: null, label: x.label, unit: kgUnit ? "kg" : unit },
        x.amount,
        day,
      );
    }
  }
  const hazardList: HazardTotal[] = [
    ...[...hazardItems.values()]
      .filter((i) => i.active || hazardTotals.has(`item:${i.code}`))
      .map((item) => hazardTotals.get(`item:${item.code}`) ?? { item, label: item.label, unit: item.unit, amount: 0, days: 0 }),
    ...[...hazardTotals.entries()]
      .filter(([k]) => k.startsWith("extra:"))
      .map(([, t]) => t)
      .sort((a, b) => a.label.localeCompare(b.label, "th")),
  ].map((t) => ({ ...t, amount: round(t.amount) }));

  // --- disposal register
  let disposedKg = 0;
  let disposalCount = 0;
  for (const d of disposals) {
    if (d.day < period.start || d.day > period.end) continue;
    disposedKg += d.weightKg;
    disposalCount += 1;
    const b = bucket(d.day);
    if (b) {
      b.disposed += d.weightKg;
      b.disposals += 1;
    }
  }

  for (const b of buckets) {
    b.generalMorning = round(b.generalMorning);
    b.generalAfternoon = round(b.generalAfternoon);
    b.infectiousHospital = round(b.infectiousHospital);
    b.infectiousExternal = round(b.infectiousExternal);
    b.hazardKg = round(b.hazardKg);
    b.disposed = round(b.disposed);
  }
  const weighedKg = round(hospitalKg + externalKg);
  const generalTotal = round(morning + afternoon);

  return {
    period,
    granularity,
    keys,
    periodDays: allDays.length,
    formDays: {
      general: general.length,
      infectious: infectious.length,
      hazard: hazard.length,
      pcu: pcu.length,
    },
    collectionDays: tuesdays.length,
    collectionDaysRecorded: tuesdays.filter((d) => pcuDays.has(d)).length,
    offDayCollections: [...pcuDays].filter((d) => !isCollectionDay(d)).sort(),
    general: {
      kg: generalTotal,
      morning: round(morning),
      afternoon: round(afternoon),
      days: generalDays,
      avgPerDay: generalDays > 0 ? round(generalTotal / generalDays, 1) : null,
    },
    infectious: {
      hospitalKg: round(hospitalKg),
      externalKg: round(externalKg),
      weighedKg,
      units: unitList,
      parts: { flesh: round(parts.flesh), needle: round(parts.needle), glass: round(parts.glass) },
      siteTypes: SITE_TYPES.filter((t) => typeKg.has(t)).map((type) => ({ type, kg: round(typeKg.get(type) ?? 0) })),
      sites: siteList,
    },
    hazard: { items: hazardList, kgTotal: round(hazardKg), days: hazard.length },
    disposal: { kg: round(disposedKg), count: disposalCount, ...gapOf(round(disposedKg), weighedKg) },
    buckets,
  };
}

/** Bucket gap (disposed − weighed) for the year table. */
export const bucketGap = (b: WasteBucket) => gapOf(b.disposed, round(b.infectiousHospital + b.infectiousExternal));
