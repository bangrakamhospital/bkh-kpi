/**
 * Types of the /hospital page "ตัวชี้วัดจังหวัด (PHS-KPI)": the provincial
 * KPI list of Phitsanulok (kpi.plkhealth.go.th) for อ.บางระกำ, with the
 * hospital's own result computed from HOSxP next to the provincial
 * (reported) result. Type-only, safe for server and client.
 * Aggregates only: no field here may ever hold patient or staff identity.
 */

import type { ScreeningKpiResult } from "@/lib/kpi/types";

/** Comparison operator of the provincial criterion. */
export type PhsCondition = ">=" | ">" | "<" | "<=";

/**
 * Feasibility group (docs/kpi/phs-kpi-hospital.md):
 * A = computed from HOSxP, B = partly / inferred (not computed in phase 1),
 * C = not HIS data (assessment / other systems) -> provincial result only.
 */
export type PhsGroup = "A" | "B" | "C";

/**
 * How the hospital figure relates to the district figure of the province:
 *  - direct  : the district has one hospital, the KPI measures its services
 *              -> comparable ("เทียบได้ตรง")
 *  - part    : population KPI, HOSxP covers only the hospital's catchment
 *              (ต.บางระกำ) -> part of the district ("ส่วนของอำเภอ")
 *  - differs : computable but the definition differs ("นิยามต่าง")
 *  - close   : /district only: the same KPI from the district HDC (43
 *              files) with a close, not identical, definition ("นิยามใกล้เคียง")
 *  - none    : no hospital figure
 */
export type PhsComparability = "direct" | "part" | "differs" | "close" | "none";

/**
 * Population label shown next to the own figure: hospital / catchment on
 * /hospital (HOSxP), district = the whole district on /district (HDC).
 */
export type PhsPopulation = "hospital" | "catchment" | "district";

export type PhsStatus = "pass" | "fail" | "pending";

/**
 * Page that shows the PHS-KPI list: /hospital (own result = HOSxP) or
 * /district (own result = the district HDC database, never HOSxP).
 */
export type PhsView = "hospital" | "district";

/** Where the status of a row comes from. */
export type PhsStatusSource = "hospital" | "province" | "none";

/** Rate formula of the province (`rate_formula`), normalised. */
export type PhsFormula =
  | "A/B*100"
  | "A/B*1000"
  | "A/B*100000"
  | "(B-A)/B*100"
  | "(A-B)/B*100"
  | "B/A";

/** One KPI definition of the province (sanitised: no person fields). */
export interface ProvinceKpiMeta {
  id: string;
  name: string;
  criteria: string;
  condition: PhsCondition;
  target: number;
  formula: PhsFormula;
  /** "PP&P" | "SE" | "PE" | "GE" | "HRE" (as sent). */
  excellence: string;
  /** "อำเภอ" | "จังหวัด". */
  areaLevel: string;
  department: string;
  /** Thai labels from kpi_type (KPI / KPR / PA). */
  types: string[];
}

/** Provincial monthly report of อ.บางระกำ for one KPI. */
export interface ProvinceReport {
  /** B (target) reported by the province. */
  b: number | null;
  /** Oct -> Sep, null = not reported that month. */
  months: (number | null)[];
  /** A (sum of the months). */
  a: number | null;
  rate: number | null;
  /** Status text as sent ("ผ่าน" / "ไม่ผ่าน" / ...), normalised. */
  status: PhsStatus | null;
}

/** One stored snapshot of the provincial data of a fiscal year. */
export interface ProvinceSnapshot {
  fiscalYear: number;
  kpis: ProvinceKpiMeta[];
  /** KPI id -> report of อ.บางระกำ (only KPIs that have one). */
  reports: Record<string, ProvinceReport>;
}

/** Snapshot + when it was stored / last confirmed by a sync. */
export interface ProvinceData {
  snapshot: ProvinceSnapshot | null;
  /** ISO time the snapshot content was stored (first seen). */
  storedAt: string | null;
  /** ISO time of the last successful sync (content new or unchanged). */
  lastSyncAt: string | null;
  /** ISO time of the last failed sync after lastSyncAt, if any. */
  lastFailureAt: string | null;
  /** false when the ERP database is not configured / unreachable. */
  available: boolean;
}

/** One month of the hospital series (event month, not cumulative). */
export interface HospitalMonth {
  /** "YYYY-MM". */
  month: string;
  /** A in this month; null = suppressed (small cell). */
  a: number | null;
  /** B in this month (only for "cumulative" denominators). */
  b?: number;
}

/** Hospital result of one KPI (HOSxP). */
export interface HospitalResult {
  a: number;
  b: number;
  /** Rate by the province formula, 2 decimals; null when B is 0. */
  rate: number | null;
  /**
   * "fixed" = B is known for the whole year (registry / suspects / previous
   * year); "cumulative" = B grows by month (episodes, births, tested).
   */
  bMode: "fixed" | "cumulative";
  monthly: HospitalMonth[];
  /** Set when loading failed (generic Thai text); counts are then 0. */
  error?: string;
  /**
   * /district small-cell rule (not logged in): A, B or B − A is 1–4, so
   * `a` / `b` are 0 placeholders that must not be shown; only the rate and
   * the status are published.
   */
  suppressed?: boolean;
}

export interface HospitalResults {
  fiscalYear: number;
  /** "YYYY-MM-DD" data cutoff (today for the current fiscal year). */
  dataAsOf: string;
  /** ISO time the results were computed (cache fill). */
  updatedAt: string;
  /** KPI id -> result. */
  results: Record<string, HospitalResult>;
  /**
   * Screening result the reused KPIs came from (null when it failed).
   * Server-side only: the page derives the extra hospital KPIs (DM/HT/CX/BR)
   * and the village-breakdown links from it; never pass it to the client.
   */
  screening: ScreeningKpiResult | null;
}

/**
 * One row of the page table (registry + province + own result). The
 * `hospital*` fields hold the page's own computed result: HOSxP on
 * /hospital, the district HDC database on /district (see PhsView).
 */
export interface PhsRow {
  id: string;
  name: string;
  excellence: string;
  types: string[];
  department: string;
  criteria: string;
  condition: PhsCondition | null;
  target: number | null;
  formula: PhsFormula;
  group: PhsGroup;
  comparability: PhsComparability;
  population: PhsPopulation | null;
  /** Definition shown in the popup (A, B, period, assumptions). */
  definition: string | null;
  /** Short caveat shown next to the comparability label (/district). */
  caveat: string | null;
  hospital: HospitalResult | null;
  province: ProvinceReport | null;
  /** Combined: hospital result vs criterion when there is one, else the province's. */
  status: PhsStatus;
  statusSource: PhsStatusSource;
  /** As the province reports it (pending when the province has no result). Cards/filters use this. */
  provinceStatus: PhsStatus;
  /** Hospital result vs the provincial criterion; null without a usable hospital result. */
  hospitalStatus: PhsStatus | null;
  /**
   * Main status (cards, Excellence summary, status column/filter): the
   * province's when it has evaluated the KPI, else the hospital's, else pending.
   */
  mainStatus: PhsStatus;
  mainSource: PhsStatusSource;
}

export interface PhsDashboardData {
  fiscalYear: number;
  /** Screening result of the same fiscal year (server-side only, see HospitalResults). */
  screening: ScreeningKpiResult | null;
  /** Oct -> Sep "YYYY-MM" of the fiscal year. */
  months: string[];
  rows: PhsRow[];
  hospital: {
    dataAsOf: string;
    updatedAt: string;
  } | null;
  province: {
    storedAt: string | null;
    lastSyncAt: string | null;
    lastFailureAt: string | null;
    available: boolean;
    hasSnapshot: boolean;
    /** Fiscal year of the built-in definitions used when there is no snapshot. */
    fallbackYear: number | null;
  };
}
