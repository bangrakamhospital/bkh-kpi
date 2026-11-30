/**
 * District data center (/district/center/*) — one page per item of the
 * inspection checklist (no. 4-10). HDC 43 files ONLY (never HOSxP).
 * Client-safe types. Aggregates per village unit (vid × responsible unit,
 * same keys as DistrictPpVillage); no person rows.
 */

import type {
  DistrictPpUnitDataAsOf,
  DistrictPpVillage,
} from "@/lib/kpi/district-pp-types";

/**
 * "coverage" = done / target (percent, higher is better);
 * "finding"  = people found with a result (done) among those assessed
 *              (target); shown as a share, never judged against a target.
 */
export type CenterIndicatorKind = "coverage" | "finding";

export interface CenterIndicatorDef {
  code: string;
  kind: CenterIndicatorKind;
  order: number;
  name: string;
  /** Thai group heading, e.g. "ครบอายุ 1 ปี". */
  group: string;
  /** Thai definition of target / done as counted in HDC. */
  condition: string;
  /** Thai unit, e.g. "คน". */
  unit: string;
  /** Percent goal (>=); null = no official goal confirmed (never invent one). */
  targetPercent: number | null;
  /** Short Thai note on data limits; null when none. */
  caveat: string | null;
  /** Set when this indicator's query failed (no cells for it). */
  error?: string;
}

/** Missing cell = 0/0. `key` = DistrictPpVillage.key (`${vid}:${hospcode}`). */
export interface CenterCell {
  key: string;
  code: string;
  target: number;
  done: number;
}

/**
 * Server-suppressed result of one "finding" indicator. Only district and
 * tambon scopes exist: unit and tambon totals together would allow
 * recovering small counts by subtraction. Never sent per village or unit.
 */
export interface CenterFinding {
  code: string;
  scope: "district" | "tambon";
  /** 6-digit tambon code; "6504" for the district. */
  areaCode: string;
  /** People with an assessable result. */
  target: number;
  /** People found; null = suppressed by ./small-cell (may be any value, incl. 0 or >= 5: never show it as "<5"). */
  done: number | null;
}

/** Result of one coverage page (vaccine / elderly) or of the map page. */
export interface CenterSummary {
  fiscalYear: number;
  periodStart: string;
  periodEnd: string;
  /** Inclusive end of counted data (periodEnd when closed, else today). */
  dataAsOf: string;
  closed: boolean;
  indicators: CenterIndicatorDef[];
  villages: DistrictPpVillage[];
  /** Vaccine / elderly pages: "coverage" indicators only (see findings). */
  cells: CenterCell[];
  /** "finding" indicators of the elderly page, suppressed on the server. */
  findings?: CenterFinding[];
  /** Last SERVICE date per unit; null when that query failed. */
  unitDataAsOf: DistrictPpUnitDataAsOf[] | null;
  /** Page-level Thai warnings shown above the tables (data limits). */
  warnings: string[];
  updatedAt: string;
}
