import "server-only";

import type { QueryParams } from "@/lib/db/his";
import { findClinic } from "@/lib/kpi/clinic-registry";

import { sqlCodeList } from "./screening-common";

/**
 * SQL of the eye clinic dashboard (/dept/eye), HOSxP only. Aggregates
 * only: no hn / name / cid leaves the database. Definitions:
 * docs/kpi/dept-eye.md. Verified with db-cli (2026-12-29).
 *
 *  - Visit of the clinic: ovst.main_dep IN the eye clinic's depcodes of
 *    @/lib/kpi/clinic-registry (same rule as /clinic/eye), by vstdate.
 *  - Diagnoses: ovstdiag of those visits; ICD-10 only (the code starts
 *    with a letter: ovstdiag also holds ICD-9-CM procedure codes such as
 *    eye examinations, which are not diagnoses), in any position.
 *  - Operations: iptoprt (IPD procedure codes entered by the coders), by
 *    opdate. The operating-room module (operation_list) is not used by
 *    the hospital (no rows in recent years), and ovstoprt holds no eye
 *    operation, so iptoprt is the reliable source. One admission (an) =
 *    one operation of its kind:
 *      pterygium  ICD-9-CM 11.3x  (excision / transposition of pterygium)
 *      cataract   ICD-9-CM 13.1x–13.6x (lens extraction: ICCE, ECCE,
 *                 phaco, …). 13.7x (IOL insertion) alone is NOT counted.
 *  - Revenue (finance, login only): charges, as /clinic. OPD part =
 *    vn_stat.income of the clinic visits (identical to /clinic/eye);
 *    eye-ward part = an_stat.income of admissions discharged from the eye
 *    ward(s) by dchdate, split into cataract / pterygium / other
 *    admissions (= the surgery revenue). The admitting visit's vn_stat
 *    holds OPD items only, so the parts do not overlap; clinic revenue =
 *    OPD + eye ward.
 *
 * SQL is built from source constants only (validated by sqlCodeList);
 * dates are bound as named parameters:
 *   :periodStart 'YYYY-MM-DD' first day (inclusive)
 *   :periodEnd   'YYYY-MM-DD' last day (inclusive)
 */

const eye = findClinic("eye");
if (!eye) throw new Error("eye clinic missing from clinic-registry");

/** ovst.main_dep of the eye clinic (clinic-registry, same as /clinic/eye). */
export const EYE_DEPCODES: readonly string[] = eye.depcodes;

/** ipt.ward of the eye ward (Ward ตา, day surgery). */
export const EYE_WARDS = ["16"] as const;

/** ICD-9-CM prefixes (iptoprt.icd9 has no dot). */
export const PTERYGIUM_ICD9_PREFIXES = ["113"] as const;
export const CATARACT_ICD9_PREFIXES = ["131", "132", "133", "134", "135", "136"] as const;

/** Diagnoses listed per period (by visits with the code in any position). */
export const TOP_DX = 15;
/** Diagnoses followed day by day / month by month (the first TOP_DX ones). */
export const TREND_DX = 5;

const IN_PERIOD = (col: string) =>
  `${col} >= :periodStart AND ${col} < DATE_ADD(:periodEnd, INTERVAL 1 DAY)`;

function likeAny(col: string, prefixes: readonly string[]): string {
  // sqlCodeList validates every literal ([0-9A-Za-z._]); then quote as LIKE 'x%'
  sqlCodeList(prefixes);
  return `(${prefixes.map((p) => `${col} LIKE '${p}%'`).join(" OR ")})`;
}

const DEPS = sqlCodeList(EYE_DEPCODES);
const WARDS = sqlCodeList(EYE_WARDS);
const VISIT_WHERE = `o.main_dep IN (${DEPS})
    AND ${IN_PERIOD("o.vstdate")}`;
const ICD10_ONLY = (col: string) => `${col} REGEXP '^[A-Z]'`;
const PTERYGIUM = likeAny("p.icd9", PTERYGIUM_ICD9_PREFIXES);
const CATARACT = likeAny("p.icd9", CATARACT_ICD9_PREFIXES);

/**
 * The counts are loaded once per fiscal year (period = the fiscal year,
 * capped at today) and suppressed together in the loader, so that the
 * month view and the year view publish the same decision for every cell.
 */

/** Visits per vstdate. */
export const EYE_DAYS_SQL = `
SELECT DATE_FORMAT(o.vstdate, '%Y-%m-%d') AS d,
       COUNT(*)                            AS visits
FROM ovst o
WHERE ${VISIT_WHERE}
GROUP BY o.vstdate
`;

/**
 * Distinct people per month; WITH ROLLUP row (ym = NULL) = the period
 * (people counted once).
 */
export const EYE_PERSONS_SQL = `
SELECT DATE_FORMAT(o.vstdate, '%Y-%m') AS ym,
       COUNT(DISTINCT o.hn)            AS persons
FROM ovst o
WHERE ${VISIT_WHERE}
GROUP BY ym WITH ROLLUP
`;

/** Per opdate: admissions with a pterygium / cataract operation code (ix_opdate range). */
export const EYE_OPS_SQL = `
SELECT DATE_FORMAT(p.opdate, '%Y-%m-%d')            AS d,
       COUNT(DISTINCT IF(${PTERYGIUM}, p.an, NULL)) AS pterygium,
       COUNT(DISTINCT IF(${CATARACT}, p.an, NULL))  AS cataract
FROM iptoprt p
WHERE ${IN_PERIOD("p.opdate")}
  AND (${PTERYGIUM} OR ${CATARACT})
GROUP BY p.opdate
`;

/**
 * Visits per (vstdate, ICD-10) of the clinic visits, the code in any
 * position. All codes: the loader ranks them per month / per year (one
 * scan of the period instead of one query per view).
 */
export const EYE_DX_DAYS_SQL = `
SELECT DATE_FORMAT(o.vstdate, '%Y-%m-%d') AS d,
       d.icd10                            AS code,
       COUNT(DISTINCT o.vn)               AS visits
FROM ovst o
JOIN ovstdiag d
  ON d.vn = o.vn
WHERE ${VISIT_WHERE}
  AND ${ICD10_ONLY("d.icd10")}
GROUP BY o.vstdate, d.icd10
`;

/**
 * Names of `count` ICD-10 codes, bound as :c0 .. :c<count-1> (the codes
 * come from the database, so they are parameters, never SQL text).
 */
export function eyeDxNamesSql(count: number): string {
  if (!Number.isInteger(count) || count < 1 || count > 500) throw new Error("bad code count");
  const params = Array.from({ length: count }, (_, i) => `:c${i}`).join(", ");
  return `
SELECT i.code, i.name AS name_en, i.tname AS name_th
FROM icd101 i
WHERE i.code IN (${params})
`;
}

/**
 * Eye-ward admissions per month of regdate (login only) and those without
 * a pterygium / cataract code yet (not coded, or another operation).
 */
export const EYE_WARD_CODING_SQL = `
SELECT DATE_FORMAT(a.regdate, '%Y-%m') AS ym,
       COUNT(*) AS admissions,
       SUM(NOT EXISTS (
         SELECT 1 FROM iptoprt p
         WHERE p.an = a.an AND (${PTERYGIUM} OR ${CATARACT})
       )) AS without_code
FROM ipt a
WHERE a.ward IN (${WARDS})
  AND ${IN_PERIOD("a.regdate")}
GROUP BY ym
`;

/**
 * OPD revenue per month (login only): charges of the clinic visits by
 * vstdate (vn_stat.income), identical to /clinic/eye.
 */
export const EYE_OPD_REVENUE_SQL = `
SELECT DATE_FORMAT(o.vstdate, '%Y-%m') AS ym,
       COUNT(*)                        AS visits,
       SUM(COALESCE(vs.income, 0))     AS baht
FROM ovst o
LEFT JOIN vn_stat vs
  ON vs.vn = o.vn
WHERE ${VISIT_WHERE}
GROUP BY ym
ORDER BY ym
`;

/**
 * Eye-ward revenue per discharge date and operation type (login only):
 * charges of every admission discharged from the eye ward (an_stat.income
 * = every opitemrece item of the an). Type of an admission:
 *   'C' cataract   any 13.1x–13.6x code (also when 11.3x is coded too)
 *   'P' pterygium  11.3x and no cataract code
 *   'O' other      neither (other eye operation, or not coded yet)
 * Breakdown by an_stat income group (incNN = income.income_group NN):
 * inc06 procedure / anaesthesia, inc08 prosthesis / devices (IOL),
 * inc12 drugs, inc16 room; the rest = baht minus those.
 */
export const EYE_WARD_REVENUE_SQL = `
SELECT DATE_FORMAT(y.dchdate, '%Y-%m-%d') AS d,
       y.cat                               AS cat,
       COUNT(*)                            AS ans,
       SUM(COALESCE(s.income, 0))          AS baht,
       SUM(COALESCE(s.inc06, 0))           AS procedure_baht,
       SUM(COALESCE(s.inc08, 0))           AS device_baht,
       SUM(COALESCE(s.inc12, 0))           AS drug_baht,
       SUM(COALESCE(s.inc16, 0))           AS room_baht
FROM (
  SELECT a.an, a.dchdate,
         CASE
           WHEN EXISTS (SELECT 1 FROM iptoprt p WHERE p.an = a.an AND ${CATARACT}) THEN 'C'
           WHEN EXISTS (SELECT 1 FROM iptoprt p WHERE p.an = a.an AND ${PTERYGIUM}) THEN 'P'
           ELSE 'O'
         END AS cat
  FROM ipt a
  WHERE a.ward IN (${WARDS})
    AND ${IN_PERIOD("a.dchdate")}
) y
LEFT JOIN an_stat s
  ON s.an = y.an
GROUP BY y.dchdate, y.cat
ORDER BY d, cat
`;

export function eyeParams(periodStart: string, periodEnd: string): QueryParams {
  return { periodStart, periodEnd };
}
