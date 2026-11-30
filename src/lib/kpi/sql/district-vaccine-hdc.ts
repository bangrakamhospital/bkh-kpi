import "server-only";

import type { QueryParams } from "@/lib/db/read-only-pool";
import { plus, reachesAge } from "./district-ppbasic-hdc";
import {
  hdcDateParam,
  HDC_DATA_START_ISO,
  HDC_UNIT_CODE,
  RESIDENTS_CTE,
  type HdcScreeningSqlContext,
} from "./hdc-common";
import {
  EPI_AGE_COHORTS,
  EPI_DOSE,
  type EpiDose,
} from "./ppbasic-child-hosxp";
import { minusYears, sqlCodeList } from "./screening-common";

/**
 * Vaccine coverage of children 0-5 years (/district/center/vaccine,
 * checklist item 6) from the EPI file of HDC ONLY (`sub_hdc`). Same
 * cohorts and codes as DISTRICT_EPI_PERSONS_SQL (EPI_AGE_COHORTS /
 * EPI_DOSE) without the ป.6 class. Definitions, FY2569 figures and the
 * UNDER-count caused by missing history: docs/kpi/district-center.md.
 *
 * Target: Thai residents turning 1, 2, 3 or 5 years in
 *   [:periodStart, :dataAsOf] (each child is in at most one cohort).
 * Done:   the dose is in EPI (any unit, any vaccineplace) between the
 *   child's birth date and :dataAsOf. The bounds drop bad dates
 *   (1899…, 2123…). Nothing is adjusted or imputed.
 */

/**
 * Age (months) at which each dose is due; only used to tell whose dose was
 * due before HDC_DATA_START_ISO, never for done. Checked against the ages
 * at vaccination in HDC FY2569, where MMR2 is given at 18 months (not 30).
 * IPV: one dose is enough (I11 or I12), so the first one (2 months).
 */
export const EPI_DUE_MONTHS: Readonly<Partial<Record<EpiDose, number>>> = {
  BCG: 0,
  HBV1: 0,
  IPV: 2,
  DTP_HB3: 6,
  OPV3: 6,
  MMR1: 9,
  JE1: 12,
  DTP4: 18,
  OPV4: 18,
  MMR2: 18,
  JE2: 30,
  DTP5: 48,
  OPV5: 48,
};

function dueMonths(dose: EpiDose): number {
  const months = EPI_DUE_MONTHS[dose];
  if (months === undefined) throw new Error(`no due age for ${dose}`);
  return months;
}

const COHORT_DOSES = [
  ...new Set(EPI_AGE_COHORTS.flatMap((c) => [...c.doses])),
] as EpiDose[];
const COHORT_CODES = COHORT_DOSES.flatMap((d) => [...EPI_DOSE[d]]);

const col = (dose: EpiDose) => dose.toLowerCase();

/** 1 when the dose of child `c` was due on / after :historyStart. */
const recentSql = (dose: EpiDose) =>
  `${plus("c.birth", dueMonths(dose), "MONTH")} >= :historyStart`;

/** The dose of the cohort that is due first (the least recorded one). */
const firstDose = (doses: readonly EpiDose[]): EpiDose =>
  doses.reduce((a, b) => (dueMonths(b) < dueMonths(a) ? b : a));

const perCohort = (expr: (doses: readonly EpiDose[]) => string) =>
  `CASE c.years${EPI_AGE_COHORTS.map(
    (c) => `
           WHEN ${c.years} THEN ${expr(c.doses)}`,
  ).join("")}
           ELSE 0 END`;

/**
 * -> rows { vid, hospcode, years, target, complete, complete_recent,
 *    <dose> = children with the dose, <dose>_recent = children whose dose
 *    was due on / after the start of the HDC data } (lower-case columns;
 * only the doses of the row's cohort are meaningful).
 */
export const DISTRICT_VACCINE_SQL = {
  sql: `${RESIDENTS_CTE},
child AS (
  SELECT r.cid, r.vid, r.hospcode, r.birth,
         CASE${EPI_AGE_COHORTS.map(
           (c) => `
           WHEN ${reachesAge("r.birth", c.years, "YEAR")} THEN ${c.years}`,
         ).join("")}
           ELSE 0 END AS years
  FROM residents r
  WHERE r.nation = '099'
    AND r.birth > :bornAfter
    AND r.birth <= :dataAsOf
),
per_child AS (
  SELECT c.cid, c.vid, c.hospcode, c.birth, c.years,
         ${COHORT_DOSES.map(
           (d) =>
             `COALESCE(MAX(e.vaccinetype IN (${sqlCodeList(EPI_DOSE[d])})), 0) AS ${col(d)}`,
         ).join(`,
         `)}
  FROM child c
  LEFT JOIN epi e
    ON e.cid = c.cid
   AND e.date_serv >= c.birth
   AND e.date_serv <= :dataAsOf
   AND e.vaccinetype IN (${sqlCodeList(COHORT_CODES)})
  WHERE c.years > 0
  GROUP BY c.cid, c.vid, c.hospcode, c.birth, c.years
)
SELECT c.vid AS vid,
       ${HDC_UNIT_CODE("c.hospcode")} AS hospcode,
       c.years AS years,
       COUNT(*) AS target,
       SUM(${perCohort((doses) => `(${doses.map((d) => `c.${col(d)}`).join(" + ")} = ${doses.length})`)}) AS complete,
       SUM(${perCohort((doses) => recentSql(firstDose(doses)))}) AS complete_recent,
       ${COHORT_DOSES.map(
         (d) => `SUM(c.${col(d)}) AS ${col(d)},
       SUM(${recentSql(d)}) AS ${col(d)}_recent`,
       ).join(`,
       `)}
FROM per_child c
GROUP BY 1, 2, 3
`,
  buildParams: (ctx: HdcScreeningSqlContext): QueryParams => ({
    periodStart: hdcDateParam(ctx.periodStart),
    dataAsOf: hdcDateParam(ctx.dataAsOf),
    historyStart: hdcDateParam(HDC_DATA_START_ISO),
    // Oldest cohort (5 years) + margin; the exact window is reachesAge().
    bornAfter: hdcDateParam(minusYears(ctx.periodStart, 6)),
  }),
};
