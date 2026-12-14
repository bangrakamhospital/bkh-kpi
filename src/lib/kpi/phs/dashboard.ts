import "server-only";

import { cacheLife, cacheTag, io } from "next/cache";

import { fiscalYearRange } from "@/lib/kpi/fiscal-year";
import { getPhsHospitalResults } from "./hospital";
import { readProvinceData } from "./province-store";
import { PHS_PROVINCE_CACHE_TAG } from "./province-sync";
import { evaluateStatus } from "./rate";
import {
  compareKpiId,
  feasibilityOf,
  PHS_FALLBACK_FISCAL_YEAR,
  PHS_FALLBACK_KPIS,
  type PhsFeasibility,
} from "./registry";
import { DISTRICT_LEVEL } from "./province-schema";
import type {
  HospitalResults,
  PhsDashboardData,
  PhsRow,
  ProvinceData,
  ProvinceKpiMeta,
} from "./types";

/**
 * Page data of /hospital: provincial KPI list (stored snapshot, else the
 * FY2569 definitions shipped in the registry) + hospital results.
 * mainStatus (cards, Excellence summary, status column/filter) = the
 * province's status when it has evaluated the KPI (so a reported year matches
 * the provincial site), else the hospital's (a year the province has not
 * reported yet still shows the real-time results). provinceStatus = the
 * province's own status; hospitalStatus =
 * hospital result vs the provincial criterion. status = hospital first, else
 * province ("statusSource"), shown as the secondary "ตามผล รพ." figures.
 */

/** Snapshot read, cached briefly so a new sync shows up within minutes. Shared by /hospital and /district. */
export async function loadProvince(fiscalYear: number): Promise<ProvinceData> {
  "use cache";
  cacheTag(PHS_PROVINCE_CACHE_TAG);
  const data = await readProvinceData(fiscalYear);
  // Exactly one cacheLife call per invocation.
  cacheLife("minutes");
  return data;
}

export interface BuildRowsOptions {
  /**
   * "province" (/hospital): main status = the province's when reported,
   * else the own result's. "own" (/district): main status = the own result
   * only (pending without one); the province is a reference figure.
   */
  mainBy?: "province" | "own";
  /** Only these KPI ids (default: every district-level KPI). */
  only?: ReadonlySet<string>;
}

/**
 * Rows of the district-level KPIs. `hospital` = the page's own results
 * (HOSxP on /hospital, HDC on /district) and `feasibility` its registry.
 */
export function buildRows(
  kpis: readonly ProvinceKpiMeta[],
  province: ProvinceData,
  hospital: Pick<HospitalResults, "results"> | null,
  feasibility: (id: string) => PhsFeasibility = feasibilityOf,
  { mainBy = "province", only }: BuildRowsOptions = {},
): PhsRow[] {
  return kpis
    .filter((k) => k.areaLevel === DISTRICT_LEVEL && (!only || only.has(k.id)))
    .slice()
    .sort((x, y) => compareKpiId(x.id, y.id))
    .map((k): PhsRow => {
      const f = feasibility(k.id);
      const h = hospital?.results[k.id] ?? null;
      const p = province.snapshot?.reports[k.id] ?? null;
      const hospitalUsable = h !== null && h.error === undefined && h.rate !== null;
      const provinceStatus: PhsRow["provinceStatus"] = p
        ? (p.status ?? evaluateStatus(k.condition, k.target, p.rate))
        : "pending";
      const hospitalStatus: PhsRow["hospitalStatus"] = hospitalUsable
        ? evaluateStatus(k.condition, k.target, h.rate)
        : null;
      const mainSource: PhsRow["mainSource"] =
        mainBy === "province" && provinceStatus !== "pending"
          ? "province"
          : hospitalStatus
            ? "hospital"
            : "none";
      const mainStatus: PhsRow["mainStatus"] =
        mainSource === "province" ? provinceStatus : (hospitalStatus ?? "pending");
      let status: PhsRow["status"] = "pending";
      let statusSource: PhsRow["statusSource"] = "none";
      if (hospitalUsable) {
        status = hospitalStatus ?? "pending";
        statusSource = "hospital";
      } else if (p && mainBy === "province") {
        status = provinceStatus;
        statusSource = "province";
      }
      return {
        id: k.id,
        name: k.name,
        excellence: k.excellence,
        types: k.types,
        department: k.department,
        criteria: k.criteria,
        condition: k.condition,
        target: k.target,
        formula: k.formula,
        group: f.group,
        comparability: h ? f.comparability : "none",
        population: h ? f.population : null,
        definition: f.definition,
        caveat: h ? (f.caveat ?? null) : null,
        hospital: h,
        province: p,
        status,
        statusSource,
        provinceStatus,
        hospitalStatus,
        mainStatus,
        mainSource,
      };
    });
}

/**
 * Must render inside <Suspense> (io() first).
 * @throws RangeError for an invalid fiscal year (from the hospital loader).
 */
export async function getPhsDashboard(fiscalYear: number): Promise<PhsDashboardData> {
  await io();
  const [province, hospital] = await Promise.all([
    loadProvince(fiscalYear),
    getPhsHospitalResults(fiscalYear),
  ]);
  return {
    fiscalYear,
    screening: hospital.screening,
    months: fiscalYearRange(fiscalYear).months,
    rows: buildRows(provinceKpis(province), province, hospital),
    hospital: { dataAsOf: hospital.dataAsOf, updatedAt: hospital.updatedAt },
    province: provinceStatus(province),
  };
}

/** KPI list of the snapshot, else the FY2569 definitions of the registry. */
export function provinceKpis(province: ProvinceData): readonly ProvinceKpiMeta[] {
  return province.snapshot?.kpis ?? PHS_FALLBACK_KPIS;
}

/** Snapshot state shown in the page header. */
export function provinceStatus(province: ProvinceData): PhsDashboardData["province"] {
  return {
    storedAt: province.storedAt,
    lastSyncAt: province.lastSyncAt,
    lastFailureAt: province.lastFailureAt,
    available: province.available,
    hasSnapshot: province.snapshot !== null,
    fallbackYear: province.snapshot ? null : PHS_FALLBACK_FISCAL_YEAR,
  };
}
