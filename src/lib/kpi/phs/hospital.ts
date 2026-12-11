import "server-only";

import type { RowDataPacket } from "mysql2";
import { cacheLife, cacheTag, io } from "next/cache";

import { HisQueryError, query } from "@/lib/db/his";
import {
  getScreeningKpi,
  resolveDataSourceKind,
  resolveScreeningPeriod,
  type ScreeningPeriod,
} from "@/lib/kpi/screening";
import { isSmallCell } from "@/lib/kpi/small-cell";
import {
  LAB_REPEAT_SQL,
  NEONATAL_SQL,
  phsParams,
  STROKE_SQL,
  type RepeatTest,
} from "@/lib/kpi/sql/phs-hosxp";
import type { RatioCode, ScreeningKpiResult } from "@/lib/kpi/types";
import { computeRate } from "./rate";
import {
  PHS_FEASIBILITY,
  type PhsHospitalKey,
} from "./registry";
import type { HospitalMonth, HospitalResult, HospitalResults, PhsFormula } from "./types";

/**
 * Hospital results (HOSxP) of the provincial KPIs on /hospital.
 *  - DMC / HTC / RLU_* / STEMI / CKD5 reuse the screening dashboard loader
 *    (getScreeningKpi, its own "use cache" entry; the same result also feeds
 *    the extra DM/HT/CX/BR rows and the village links of /hospital)
 *  - STROKE / NEONATAL / REPEAT_* run the SQL of `@/lib/kpi/sql/phs-hosxp`
 *    in this module's "use cache" scope (cacheLife hours; minutes when a
 *    query failed). Invalidate with revalidateTag(PHS_HOSPITAL_CACHE_TAG).
 * Death counts per month (KPI14 / 15.1 / 16) are small-cell suppressed
 * here, on the server, so the exact 1-4 never reach the browser.
 */

export const PHS_HOSPITAL_CACHE_TAG = "kpi:phs-hospital";

const LOAD_ERROR = "ไม่สามารถดึงข้อมูลตัวชี้วัดนี้ได้";
const MOCK_ERROR = "โหมดข้อมูลตัวอย่างไม่มีตัวชี้วัดนี้";

type OwnKey = "STROKE" | "NEONATAL" | `REPEAT_${RepeatTest}`;

const SCREENING_KEYS: Partial<Record<PhsHospitalKey, RatioCode>> = {
  DMC: "DMC",
  HTC: "HTC",
  RLU_HBA1C: "RLU_HBA1C",
  RLU_LDL: "RLU_LDL",
  RLU_CR: "RLU_CR",
  STEMI: "STEMI",
};

/** KPI id -> province formula used for the hospital rate (same as PHS). */
const FORMULA_BY_KEY: Record<PhsHospitalKey, PhsFormula> = {
  DMC: "A/B*100",
  HTC: "A/B*100",
  RLU_HBA1C: "A/B*100",
  RLU_LDL: "A/B*100",
  RLU_CR: "A/B*100",
  STEMI: "A/B*100",
  CKD5: "(B-A)/B*100",
  STROKE: "A/B*100",
  NEONATAL: "A/B*1000",
  REPEAT_HBA1C: "A/B*100",
  REPEAT_LDL: "A/B*100",
  REPEAT_CHOL: "A/B*100",
  REPEAT_TG: "A/B*100",
};

interface MonthCount {
  a: number;
  b: number;
}

function failed(months: string[], error: string): HospitalResult {
  return {
    a: 0,
    b: 0,
    rate: null,
    bMode: "fixed",
    monthly: months.map((month) => ({ month, a: 0 })),
    error,
  };
}

function build(
  key: PhsHospitalKey,
  a: number,
  b: number,
  bMode: HospitalResult["bMode"],
  monthly: HospitalMonth[],
): HospitalResult {
  return { a, b, rate: computeRate(FORMULA_BY_KEY[key], a, b), bMode, monthly };
}

function logError(key: string, err: unknown): void {
  const name = err instanceof Error ? err.name : "UnknownError";
  const code = err instanceof HisQueryError ? (err.code ?? "") : "";
  console.error(`[kpi/phs] hospital ${key} failed: ${name}${code ? ` (${code})` : ""}`);
}

/* --------------------------- own SQL (cached) ---------------------------- */

interface YmRow extends RowDataPacket {
  ym: string;
  a: number | string;
  b: number | string;
}

interface RepeatRow extends RowDataPacket {
  test: string;
  first_ym: string;
  repeat_ym: string | null;
  n: number | string;
}

type OwnResults = Record<OwnKey, HospitalResult>;

function fromMonthly(
  key: PhsHospitalKey,
  months: string[],
  byMonth: Map<string, MonthCount>,
): HospitalResult {
  let a = 0;
  let b = 0;
  const monthly = months.map((month): HospitalMonth => {
    const m = byMonth.get(month) ?? { a: 0, b: 0 };
    a += m.a;
    b += m.b;
    return { month, a: m.a, b: m.b };
  });
  return build(key, a, b, "cumulative", monthly);
}

async function loadOwnResults(fiscalYear: number): Promise<{
  dataAsOf: string;
  updatedAt: string;
  results: OwnResults;
}> {
  "use cache";
  cacheTag(PHS_HOSPITAL_CACHE_TAG);

  const now = new Date();
  const period = resolveScreeningPeriod(fiscalYear, now);
  const months = period.months;
  const params = phsParams(period.range.start, period.dataAsOf);
  const repeatKeys = ["HBA1C", "LDL", "CHOL", "TG"] as const;

  if (resolveDataSourceKind() === "mock") {
    cacheLife("hours");
    const mock = failed(months, MOCK_ERROR);
    return {
      dataAsOf: period.dataAsOf,
      updatedAt: now.toISOString(),
      results: {
        STROKE: mock,
        NEONATAL: mock,
        REPEAT_HBA1C: mock,
        REPEAT_LDL: mock,
        REPEAT_CHOL: mock,
        REPEAT_TG: mock,
      },
    };
  }

  const [stroke, neonatal, repeat] = await Promise.allSettled([
    query<YmRow>(STROKE_SQL, params),
    query<YmRow>(NEONATAL_SQL, params),
    query<RepeatRow>(LAB_REPEAT_SQL, params),
  ]);

  const ymResult = (key: "STROKE" | "NEONATAL", s: PromiseSettledResult<YmRow[]>) => {
    if (s.status === "rejected") {
      logError(key, s.reason);
      return failed(months, LOAD_ERROR);
    }
    const byMonth = new Map<string, MonthCount>();
    for (const r of s.value) byMonth.set(r.ym, { a: Number(r.a), b: Number(r.b) });
    return fromMonthly(key, months, byMonth);
  };

  const results = {
    STROKE: ymResult("STROKE", stroke),
    NEONATAL: ymResult("NEONATAL", neonatal),
  } as OwnResults;

  for (const test of repeatKeys) {
    const key = `REPEAT_${test}` as const;
    if (repeat.status === "rejected") {
      results[key] = failed(months, LOAD_ERROR);
      continue;
    }
    const byMonth = new Map<string, MonthCount>();
    const bump = (ym: string, field: "a" | "b", n: number) => {
      const m = byMonth.get(ym) ?? { a: 0, b: 0 };
      m[field] += n;
      byMonth.set(ym, m);
    };
    for (const r of repeat.value) {
      if (r.test !== test) continue;
      bump(r.first_ym, "b", Number(r.n));
      if (r.repeat_ym) bump(r.repeat_ym, "a", Number(r.n));
    }
    results[key] = fromMonthly(key, months, byMonth);
  }
  if (repeat.status === "rejected") logError("REPEAT", repeat.reason);

  const anyFailed = [stroke, neonatal, repeat].some((s) => s.status === "rejected");
  // Exactly one cacheLife call per invocation.
  if (anyFailed) cacheLife("minutes");
  else cacheLife("hours");

  return { dataAsOf: period.dataAsOf, updatedAt: now.toISOString(), results };
}

/* ------------------------- reuse of the screening ------------------------ */

function fromScreening(
  key: PhsHospitalKey,
  screening: ScreeningKpiResult | null,
  months: string[],
): HospitalResult {
  if (!screening) return failed(months, LOAD_ERROR);
  if (key === "CKD5") {
    const r = screening.reduction.find((x) => x.code === "CKD5");
    if (!r || r.error) return failed(months, r?.error ?? LOAD_ERROR);
    const byMonth = new Map(r.monthly.map((m) => [m.month, m.currentCases]));
    return build(
      key,
      r.currentCases,
      r.previousCases,
      "fixed",
      months.map((month) => ({ month, a: byMonth.get(month) ?? 0 })),
    );
  }
  const code = SCREENING_KEYS[key];
  const ind = code ? screening.indicators.find((x) => x.code === code) : undefined;
  if (!ind || ind.error) return failed(months, ind?.error ?? LOAD_ERROR);
  const byMonth = new Map(ind.monthly.map((m) => [m.month, m]));
  const cumulative = key === "STEMI";
  return build(
    key,
    ind.numerator,
    ind.denominator,
    cumulative ? "cumulative" : "fixed",
    months.map((month) => {
      const m = byMonth.get(month);
      return cumulative
        ? { month, a: m?.screened ?? 0, b: m?.eligible ?? 0 }
        : { month, a: m?.screened ?? 0 };
    }),
  );
}

/**
 * KPIs flagged suppressMonthly (deaths): monthly A of 1-4 is hidden and
 * the monthly B is dropped (a month with B = 1 would reveal a hidden A).
 * Yearly A / B stay, as the province publishes them.
 */
function suppress(result: HospitalResult): HospitalResult {
  return {
    ...result,
    monthly: result.monthly.map((m) => ({
      month: m.month,
      a: m.a !== null && isSmallCell(m.a) ? null : m.a,
    })),
  };
}

/**
 * Hospital results of every KPI that has a hospitalKey, by KPI id.
 * Must render inside <Suspense> (io() first: HIS is never queried during
 * prerender). Never throws for a single KPI: failures carry `error`.
 * @throws RangeError when fiscalYear is not an integer in [2560, current FY].
 */
export async function getPhsHospitalResults(fiscalYear: number): Promise<HospitalResults> {
  await io();
  const period: ScreeningPeriod = resolveScreeningPeriod(fiscalYear, new Date());
  const [screening, own] = await Promise.all([
    getScreeningKpi(fiscalYear).catch((err: unknown) => {
      logError("SCREENING", err);
      return null;
    }),
    loadOwnResults(fiscalYear),
  ]);

  const results: Record<string, HospitalResult> = {};
  for (const [id, f] of Object.entries(PHS_FEASIBILITY)) {
    const key = f.hospitalKey;
    if (!key) continue;
    const ownResult = (own.results as Partial<Record<PhsHospitalKey, HospitalResult>>)[key];
    const r = ownResult ?? fromScreening(key, screening, period.months);
    results[id] = f.suppressMonthly ? suppress(r) : r;
  }

  return {
    fiscalYear: period.fy,
    dataAsOf: own.dataAsOf,
    updatedAt: screening && screening.updatedAt < own.updatedAt ? screening.updatedAt : own.updatedAt,
    results,
    screening,
  };
}
