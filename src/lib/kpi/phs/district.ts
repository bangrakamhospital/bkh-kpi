import "server-only";

import { io } from "next/cache";

import {
  getDistrictCavityFree,
  getDistrictCkd5,
  getDistrictDspm,
  getDistrictScreening,
} from "@/lib/kpi/district";
import { isDistrictCode } from "@/lib/kpi/district-areas";
import { fiscalYearRange } from "@/lib/kpi/fiscal-year";
import { resolveScreeningPeriod } from "@/lib/kpi/screening";
import type {
  DistrictCkd5Result,
  DistrictKpiCode,
  DistrictScreeningResult,
} from "@/lib/kpi/types";
import { buildRows, loadProvince, provinceKpis, provinceStatus } from "./dashboard";
import {
  DISTRICT_EXTRA_CODES,
  districtFeasibilityOf,
  PHS_DISTRICT_SOURCES,
  type DistrictExtraCode,
} from "./district-registry";
import { computeRate } from "./rate";
import type { HospitalResult, PhsDashboardData, PhsFormula, PhsRow } from "./types";

/**
 * Page data of /district: the provincial PHS-KPI list (same snapshot as
 * /hospital) with the district's own results computed from the district
 * HDC database ONLY (never HOSxP), plus the extra district HDC indicators
 * that are not PHS-KPIs. Reuses the cached HDC loaders of the old district
 * page (`@/lib/kpi/district`, "use cache" hours), so the popup breakdown
 * (/api/kpi/district/screening) hits the same cache.
 * Aggregates only. STEMI (small numbers) is never loaded here.
 */

const LOAD_ERROR = "ไม่สามารถดึงข้อมูลจาก HDC ได้";

/** One extra district indicator (server-side only; the page derives display rows). */
export type DistrictExtraResult =
  | { code: Exclude<DistrictExtraCode, "CKD5">; result: DistrictScreeningResult | null; error: string | null }
  | { code: "CKD5"; result: DistrictCkd5Result | null; error: string | null };

export interface PhsDistrictDashboardData {
  fiscalYear: number;
  /** Oct -> Sep "YYYY-MM". */
  months: string[];
  rows: PhsRow[];
  /** "YYYY-MM-DD" HDC cutoff of the fiscal year (today for the current one). */
  dataAsOf: string;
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

/** A / B of one mapped district indicator (HDC). */
async function countsOf(code: DistrictKpiCode, fiscalYear: number): Promise<{ a: number; b: number }> {
  if (code === "DSPM") {
    const d = (await getDistrictDspm(fiscalYear)).district;
    // Province / KPI Template: B = children screened (not the HDC report's target).
    return { a: d.normalFirst + d.normalAfter, b: d.screened };
  }
  if (code === "CAVITY_FREE") {
    const d = (await getDistrictCavityFree(fiscalYear)).district;
    return { a: d.cavityFree, b: d.examined };
  }
  if (isDistrictCode(code)) {
    const d = (await getDistrictScreening(code, fiscalYear)).district;
    return { a: d.numerator, b: d.denominator };
  }
  throw new RangeError(`not a mapped district code: ${code}`);
}

async function ownResult(
  code: DistrictKpiCode,
  fiscalYear: number,
  formula: PhsFormula,
): Promise<HospitalResult> {
  try {
    const { a, b } = await countsOf(code, fiscalYear);
    return { a, b, rate: computeRate(formula, a, b), bMode: "fixed", monthly: [] };
  } catch (err) {
    logFailure(code, err);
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

/**
 * Must render inside <Suspense> (io() first). Never throws for a single
 * indicator: failures carry `error`.
 * @throws RangeError for an invalid fiscal year.
 */
export async function getPhsDistrictDashboard(fiscalYear: number): Promise<PhsDistrictDashboardData> {
  await io();
  const period = resolveScreeningPeriod(fiscalYear, new Date());
  const province = await loadProvince(fiscalYear);
  const kpis = provinceKpis(province);
  const formulaOf = (id: string): PhsFormula => kpis.find((k) => k.id === id)?.formula ?? "A/B*100";

  const sources = Object.entries(PHS_DISTRICT_SOURCES);
  const [own, extras] = await Promise.all([
    Promise.all(
      sources
        .filter(([, s]) => !s.loginOnly)
        .map(async ([id, s]) => [id, await ownResult(s.code, period.fy, formulaOf(id))] as const),
    ),
    Promise.all(DISTRICT_EXTRA_CODES.map((code) => extraResult(code, period.fy))),
  ]);

  return {
    fiscalYear: period.fy,
    months: fiscalYearRange(period.fy).months,
    rows: buildRows(kpis, province, { results: Object.fromEntries(own) }, districtFeasibilityOf),
    dataAsOf: period.dataAsOf,
    province: provinceStatus(province),
    detailCodes: Object.fromEntries(sources.map(([id, s]) => [id, s.code])),
    ownNotes: Object.fromEntries(
      sources.filter(([, s]) => s.loginOnly).map(([id]) => [id, "ดูในรายละเอียด (ต้องเข้าสู่ระบบ)"]),
    ),
    extras,
  };
}
