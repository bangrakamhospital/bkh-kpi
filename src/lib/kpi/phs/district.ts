import "server-only";

import { cacheLife, cacheTag, io } from "next/cache";

import {
  DISTRICT_CACHE_TAG,
  getDistrictCavityFree,
  getDistrictCkd5,
  getDistrictDspm,
  getDistrictScreening,
  getDistrictStemi,
} from "@/lib/kpi/district";
import { DISTRICT_TAMBONS, isDistrictCode } from "@/lib/kpi/district-areas";
import { fiscalYearRange } from "@/lib/kpi/fiscal-year";
import { resolveDataSourceKind, resolveScreeningPeriod, SCREENING_CACHE_TAG } from "@/lib/kpi/screening";
import { isSmallCell } from "@/lib/kpi/small-cell";
import type { HdcPhsKey } from "@/lib/kpi/sql/hdc-phs";
import type {
  DistrictCkd5Result,
  DistrictKpiCode,
  DistrictScreeningResult,
} from "@/lib/kpi/types";
import {
  hisHdcFreshnessSource,
  hisHdcPhsTotalSource,
  mockHdcFreshnessSource,
  mockHdcPhsTotalSource,
  type HdcPhsTotalRaw,
  type HdcUnitFreshnessRaw,
} from "../sources/district-hdc";
import { buildRows, loadProvince, provinceKpis, provinceStatus } from "./dashboard";
import {
  DISTRICT_EXTRA_CODES,
  districtFeasibilityOf,
  PHS_DISTRICT_IDS,
  PHS_DISTRICT_SOURCES,
  type DistrictExtraCode,
  type PhsDistrictSource,
} from "./district-registry";
import { computeRate } from "./rate";
import { DISTRICT_LEVEL } from "./province-schema";
import type { HospitalResult, PhsDashboardData, PhsFormula, PhsRow } from "./types";

/**
 * Page data of /district: the provincial PHS-KPIs that the district HDC
 * database (`sub_hdc`, 43 files, never HOSxP) can compute
 * (district-registry.ts), with the district result as the MAIN result
 * (status, cards, Excellence summary) and the result the province reports
 * for อ.บางระกำ as a reference figure only. Plus the extra district HDC
 * indicators that are not PHS-KPIs.
 *
 * Loaders are "use cache" (hours) per indicator, shared with the popup
 * breakdown (/api/kpi/district/screening). At most LOAD_CONCURRENCY
 * indicators are loaded at a time so that the HDC pool (5 connections,
 * queue 50) is never flooded on a cold cache.
 *
 * Small cells (public page): without login a result whose A, B or B − A
 * is 1–4 is published as rate + status only (A / B replaced by 0 and
 * `suppressed`), on the server, so the exact counts never reach the client.
 * STEMI (KPI15.1) is loaded only for a logged-in user. Aggregates only.
 */

/** Display-name overrides on /district (the HDC cohort differs from the province wording). */
const DISTRICT_NAME_OVERRIDES: Readonly<Record<string, string>> = {
  KPI09: "MMR เข็ม 2 (เด็กอายุครบ 2 ปี)",
};

const LOAD_ERROR = "ไม่สามารถดึงข้อมูลจาก HDC ได้";
const LOAD_CONCURRENCY = 3;

/** One extra district indicator (server-side only; the page derives display rows). */
export type DistrictExtraResult =
  | { code: Exclude<DistrictExtraCode, "CKD5">; result: DistrictScreeningResult | null; error: string | null }
  | { code: "CKD5"; result: DistrictCkd5Result | null; error: string | null };

/** A district unit whose latest data is older than the month of the cutoff. */
export interface DistrictLaggingUnit {
  hospcode: string;
  name: string;
  /** "YYYY-MM-DD" latest SERVICE date; null = no data in the year. */
  lastServiceDate: string | null;
}

export interface PhsDistrictDashboardData {
  fiscalYear: number;
  /** Oct -> Sep "YYYY-MM". */
  months: string[];
  rows: PhsRow[];
  /** "YYYY-MM-DD" cutoff of the fiscal year (today for the current one, else 30 Sep). */
  dataAsOf: string;
  /** "YYYY-MM-DD" latest SERVICE date of any district unit (null = no data / unknown). */
  latestData: string | null;
  /** Units that have not sent data of the cutoff month (empty when unknown). */
  laggingUnits: DistrictLaggingUnit[];
  /** Number of district units checked for `laggingUnits` (0 = unknown). */
  unitCount: number;
  /** District-level PHS-KPIs of the province NOT listed (no data in the 43 files). */
  hiddenCount: number;
  /** true when the viewer is logged in (small cells and STEMI shown). */
  loggedIn: boolean;
  province: PhsDashboardData["province"];
  /** PHS-KPI id -> district indicator of the popup breakdown. */
  detailCodes: Record<string, DistrictKpiCode>;
  /** PHS-KPI id -> text shown instead of the HDC figure (login-only KPIs). */
  ownNotes: Record<string, string>;
  extras: DistrictExtraResult[];
}

function logFailure(code: string, err: unknown) {
  const name = err instanceof Error ? err.name : "Error";
  console.error(`[kpi/phs] district ${code} failed: ${name}`);
}

/** Runs `tasks` with at most `limit` in flight; keeps the order. */
async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Cached district total of a PHS-KPI without breakdown (aggregates only). */
async function loadPhsTotal(key: HdcPhsKey, fiscalYear: number): Promise<HdcPhsTotalRaw> {
  "use cache";
  cacheLife("hours");
  cacheTag(SCREENING_CACHE_TAG, DISTRICT_CACHE_TAG);
  const period = resolveScreeningPeriod(fiscalYear, new Date());
  return resolveDataSourceKind() === "mock"
    ? mockHdcPhsTotalSource(key)
    : hisHdcPhsTotalSource(key, { periodStart: period.range.start, dataAsOf: period.dataAsOf });
}

/** Cached latest data date of every district unit. */
async function loadFreshness(fiscalYear: number): Promise<HdcUnitFreshnessRaw[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(SCREENING_CACHE_TAG, DISTRICT_CACHE_TAG);
  const period = resolveScreeningPeriod(fiscalYear, new Date());
  return resolveDataSourceKind() === "mock"
    ? mockHdcFreshnessSource(period.dataAsOf)
    : hisHdcFreshnessSource(period.dataAsOf);
}

/** A / B of one district source. */
async function countsOf(source: PhsDistrictSource, fiscalYear: number): Promise<{ a: number; b: number }> {
  if (source.kind === "total") return loadPhsTotal(source.key, fiscalYear);
  const code = source.code;
  if (code === "DSPM") {
    const d = (await getDistrictDspm(fiscalYear)).district;
    // Province / KPI Template: B = children screened (not the HDC report's target).
    return { a: d.normalFirst + d.normalAfter, b: d.screened };
  }
  if (code === "CAVITY_FREE") {
    const d = (await getDistrictCavityFree(fiscalYear)).district;
    return { a: d.cavityFree, b: d.examined };
  }
  if (code === "STEMI") {
    const d = (await getDistrictStemi(fiscalYear)).district;
    return { a: d.deaths, b: d.episodes };
  }
  if (isDistrictCode(code)) {
    const d = (await getDistrictScreening(code, fiscalYear)).district;
    return { a: d.numerator, b: d.denominator };
  }
  throw new RangeError(`not a mapped district code: ${code}`);
}

/** Small cell: A, B or B − A of 1–4 (B − A would give A back from B). */
function isSmallResult(a: number, b: number): boolean {
  return isSmallCell(a) || isSmallCell(b) || isSmallCell(b - a);
}

async function ownResult(
  id: string,
  source: PhsDistrictSource,
  fiscalYear: number,
  formula: PhsFormula,
  loggedIn: boolean,
): Promise<HospitalResult> {
  try {
    const { a, b } = await countsOf(source, fiscalYear);
    const rate = computeRate(formula, a, b);
    if (!loggedIn && isSmallResult(a, b)) {
      return { a: 0, b: 0, rate, bMode: "fixed", monthly: [], suppressed: true };
    }
    return { a, b, rate, bMode: "fixed", monthly: [] };
  } catch (err) {
    logFailure(id, err);
    return { a: 0, b: 0, rate: null, bMode: "fixed", monthly: [], error: LOAD_ERROR };
  }
}

async function extraResult(code: DistrictExtraCode, fiscalYear: number): Promise<DistrictExtraResult> {
  try {
    return code === "CKD5"
      ? { code, result: await getDistrictCkd5(fiscalYear), error: null }
      : { code, result: await getDistrictScreening(code, fiscalYear), error: null };
  } catch (err) {
    logFailure(code, err);
    return { code, result: null, error: LOAD_ERROR } as DistrictExtraResult;
  }
}

/** Units behind the month of the cutoff (5-digit hospcodes of the district). */
function freshnessOf(
  units: readonly HdcUnitFreshnessRaw[],
  dataAsOf: string,
): Pick<PhsDistrictDashboardData, "latestData" | "laggingUnits" | "unitCount"> {
  const all = new Map<string, string>();
  for (const t of DISTRICT_TAMBONS) for (const u of t.units) if (!all.has(u.hospcode)) all.set(u.hospcode, u.name);
  const monthStart = `${dataAsOf.slice(0, 7)}-01`;
  const last = (hospcode: string) => units.find((u) => u.hospcode === hospcode)?.lastServiceDate ?? null;
  const dates = [...all.keys()].map(last).filter((d): d is string => d !== null).sort();
  const laggingUnits = [...all]
    .map(([hospcode, name]) => ({ hospcode, name, lastServiceDate: last(hospcode) }))
    .filter((u) => u.lastServiceDate === null || u.lastServiceDate < monthStart)
    .sort((x, y) => (x.lastServiceDate ?? "").localeCompare(y.lastServiceDate ?? "") || x.hospcode.localeCompare(y.hospcode));
  return { latestData: dates.at(-1) ?? null, laggingUnits, unitCount: all.size };
}

/**
 * Must render inside <Suspense> (io() first). Never throws for a single
 * indicator: failures carry `error`. `loggedIn` must come from the session
 * check of the request (hasApprovedSession), never from the client.
 * @throws RangeError for an invalid fiscal year.
 */
export async function getPhsDistrictDashboard(
  fiscalYear: number,
  { loggedIn }: { loggedIn: boolean },
): Promise<PhsDistrictDashboardData> {
  await io();
  const period = resolveScreeningPeriod(fiscalYear, new Date());
  const province = await loadProvince(fiscalYear);
  const kpis = provinceKpis(province);
  const formulaOf = (id: string): PhsFormula => kpis.find((k) => k.id === id)?.formula ?? "A/B*100";

  const sources = Object.entries(PHS_DISTRICT_SOURCES);
  const loaded = sources.filter(([, s]) => loggedIn || !(s.kind === "breakdown" && s.loginOnly));
  type Task =
    | { kind: "own"; id: string; source: PhsDistrictSource }
    | { kind: "extra"; code: DistrictExtraCode }
    | { kind: "freshness" };
  const tasks: Task[] = [
    { kind: "freshness" },
    ...loaded.map(([id, source]): Task => ({ kind: "own", id, source })),
    ...DISTRICT_EXTRA_CODES.map((code): Task => ({ kind: "extra", code })),
  ];
  const done = await mapLimit(tasks, LOAD_CONCURRENCY, async (t) => {
    if (t.kind === "own") {
      return { t, value: await ownResult(t.id, t.source, period.fy, formulaOf(t.id), loggedIn) };
    }
    if (t.kind === "extra") return { t, value: await extraResult(t.code, period.fy) };
    try {
      return { t, value: await loadFreshness(period.fy) };
    } catch (err) {
      logFailure("freshness", err);
      return { t, value: null };
    }
  });

  const own: Record<string, HospitalResult> = {};
  const extras: DistrictExtraResult[] = [];
  let freshness: HdcUnitFreshnessRaw[] | null = null;
  for (const { t, value } of done) {
    if (t.kind === "own") own[t.id] = value as HospitalResult;
    else if (t.kind === "extra") extras.push(value as DistrictExtraResult);
    else freshness = value as HdcUnitFreshnessRaw[] | null;
  }

  const districtLevel = kpis.filter((k) => k.areaLevel === DISTRICT_LEVEL);
  return {
    fiscalYear: period.fy,
    months: fiscalYearRange(period.fy).months,
    rows: buildRows(kpis, province, { results: own }, districtFeasibilityOf, {
      mainBy: "own",
      only: PHS_DISTRICT_IDS,
    }).map((r) => (r.id in DISTRICT_NAME_OVERRIDES ? { ...r, name: DISTRICT_NAME_OVERRIDES[r.id] } : r)),
    dataAsOf: period.dataAsOf,
    ...(freshness
      ? freshnessOf(freshness, period.dataAsOf)
      : { latestData: null, laggingUnits: [], unitCount: 0 }),
    hiddenCount: districtLevel.filter((k) => !PHS_DISTRICT_IDS.has(k.id)).length,
    loggedIn,
    province: provinceStatus(province),
    detailCodes: Object.fromEntries(
      sources.flatMap(([id, s]) => (s.kind === "breakdown" ? [[id, s.code] as const] : [])),
    ),
    ownNotes: Object.fromEntries(
      sources
        .filter(([, s]) => !loggedIn && s.kind === "breakdown" && s.loginOnly)
        .map(([id]) => [id, "เข้าสู่ระบบเพื่อดูผล (จำนวนน้อย)"]),
    ),
    extras,
  };
}
