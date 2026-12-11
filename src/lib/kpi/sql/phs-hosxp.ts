import "server-only";

import type { QueryParams } from "@/lib/db/his";
import { sqlCodeList } from "./screening-common";
import { SCREENING_CLINIC_CODE } from "./screening-hosxp";

/**
 * SQL of the hospital results on /hospital (provincial KPI list PHS-KPI)
 * that have no SQL elsewhere: KPI14 stroke mortality, KPI16 neonatal
 * mortality <= 28 days, KPI26.1 / 26.2 / 26.6 / 26.7 repeat lab tests
 * within 90 days. Aggregates only: no hn / name leaves the database.
 * Definitions and the db-cli verification: docs/kpi/phs-kpi-hospital.md.
 *
 * All SQL is static: codes are source constants (sqlCodeList / int list),
 * only values are bound as named parameters:
 *   :periodStart  'YYYY-MM-DD'  1 Oct of the fiscal year
 *   :dataAsOf     'YYYY-MM-DD'  data cutoff, inclusive (<= 30 Sep)
 */

/** ipt.dchtype / ipt.dchstts of a death (standard HOSxP / 43-file codes). */
const DEATH_DISCHARGE = ["08", "09"] as const;

/** Stroke, principal diagnosis (iptdiag.diagtype '1'), [from, toExclusive). */
const STROKE_ICD = ["I60", "I65"] as const; // I60–I64

/** A neonatal death: within this many days of birth. */
const NEONATAL_DAYS = 28;

/** lab_items.lab_items_code per test (verified with db-cli, provis_labcode). */
export const REPEAT_LAB_CODES = {
  HBA1C: [334], // 'HbA1c' 0531601 (same as RLU_HBA1C)
  LDL: [876, 92], // LDL-C calculated / direct 0541402 (same as RLU_LDL)
  CHOL: [102], // 'Cholesterol' 0541602
  TG: [103], // 'Triglyceride' 0546602
} as const;

export type RepeatTest = keyof typeof REPEAT_LAB_CODES;

/** A repeat = a test less than this many days after the previous one. */
export const REPEAT_DAYS = 90;

function intList(codes: readonly number[]): string {
  if (codes.length === 0) throw new Error("empty code list");
  for (const c of codes) {
    if (!Number.isSafeInteger(c) || c < 0) throw new Error(`invalid integer code: ${c}`);
  }
  return codes.join(", ");
}

const deathDischarge = (alias: string) =>
  `(${alias}.dchtype IN (${sqlCodeList(DEATH_DISCHARGE)}) OR ${alias}.dchstts IN (${sqlCodeList(DEATH_DISCHARGE)}))`;

export function phsParams(periodStart: string, dataAsOf: string): QueryParams {
  return { periodStart, dataAsOf };
}

/**
 * KPI14: per discharge month, B = admissions discharged with principal
 * diagnosis I60–I64, A = of those discharged dead. Index: ipt.dchdate.
 * Columns: ym, b, a.
 */
export const STROKE_SQL = `
SELECT DATE_FORMAT(i.dchdate, '%Y-%m')                                   AS ym,
       COUNT(DISTINCT i.an)                                              AS b,
       COUNT(DISTINCT CASE WHEN ${deathDischarge("i")} THEN i.an END)    AS a
FROM ipt i
JOIN iptdiag d
  ON d.an = i.an
 AND d.diagtype = '1'
WHERE i.dchdate >= :periodStart
  AND i.dchdate <= :dataAsOf
  AND d.icd10 >= '${STROKE_ICD[0]}'
  AND d.icd10 <  '${STROKE_ICD[1]}'
GROUP BY ym
`;

/**
 * KPI16: per birth month, B = live births of the hospital (ipt_newborn,
 * ~4k rows, scanned), A = of those died within 28 days: the newborn's
 * admission discharged dead within 28 days of birth, or patient.deathday
 * within 28 days. Deaths after referral that were never recorded here are
 * not seen. Columns: ym, b, a.
 */
export const NEONATAL_SQL = `
SELECT DATE_FORMAT(n.born_date, '%Y-%m') AS ym,
       COUNT(*)                          AS b,
       SUM(CASE
             WHEN ${deathDischarge("i")}
                  AND DATEDIFF(i.dchdate, n.born_date) BETWEEN 0 AND ${NEONATAL_DAYS} THEN 1
             WHEN p.deathday IS NOT NULL
                  AND DATEDIFF(p.deathday, n.born_date) BETWEEN 0 AND ${NEONATAL_DAYS} THEN 1
             ELSE 0
           END)                          AS a
FROM ipt_newborn n
JOIN ipt i
  ON i.an = n.an
LEFT JOIN patient p
  ON p.hn = i.hn
WHERE n.born_date >= :periodStart
  AND n.born_date <= :dataAsOf
GROUP BY ym
`;

const caseTest = Object.entries(REPEAT_LAB_CODES)
  .map(([test, codes]) => `WHEN lo.lab_items_code IN (${intList(codes)}) THEN '${test}'`)
  .join("\n              ");

const allRepeatCodes = intList(Object.values(REPEAT_LAB_CODES).flat());

/**
 * KPI26.1 / 26.2 (DM registry, HbA1c / LDL) and 26.6 / 26.7 (HT registry,
 * Cholesterol / TG), counted in PERSONS:
 *  - test day = distinct (hn, test, lab_head.order_date) with a numeric
 *    result, order date in [:periodStart, :dataAsOf]
 *  - B = registry members with >= 1 test day in the fiscal year
 *  - A = of B, two consecutive test days < 90 days apart (both in the year)
 *  - registry: clinicmember 001 (DM) / 002 (HT) status 1 "ยังรักษาอยู่",
 *    registered on or before :dataAsOf, alive in `patient` (same rule as
 *    RLU_* in hdc-rlu-hosxp.ts)
 * Rows: test, first_ym (month of the first test = month of B), repeat_ym
 * (month of the first repeat test, NULL = not repeated), n persons. The
 * loader sums B by first_ym and A by repeat_ym.
 * One pass over lab_head (ix_hn_order_date, covering, ~3 s for a year);
 * each CTE is referenced once.
 */
export const LAB_REPEAT_SQL = `
WITH t AS (
  SELECT DISTINCT h.hn,
         CASE ${caseTest}
         END AS test,
         h.order_date
  FROM lab_head h
  JOIN lab_order lo
    ON lo.lab_order_number = h.lab_order_number
  WHERE h.order_date >= :periodStart
    AND h.order_date <  DATE_ADD(:dataAsOf, INTERVAL 1 DAY)
    AND lo.lab_items_code IN (${allRepeatCodes})
    AND lo.lab_order_result REGEXP '^[<>]?[ ]*[0-9]'
), g AS (
  SELECT hn, test, order_date,
         LAG(order_date) OVER (PARTITION BY hn, test ORDER BY order_date) AS prev_date
  FROM t
), p AS (
  SELECT hn, test,
         MIN(order_date) AS first_test,
         MIN(CASE WHEN DATEDIFF(order_date, prev_date) < ${REPEAT_DAYS}
                  THEN order_date END) AS first_repeat
  FROM g
  GROUP BY hn, test
), reg AS (
  SELECT DISTINCT cm.hn, cm.clinic
  FROM clinicmember cm
  JOIN patient pt
    ON pt.hn = cm.hn
  WHERE cm.clinic IN (${sqlCodeList([SCREENING_CLINIC_CODE.DM, SCREENING_CLINIC_CODE.HT])})
    AND cm.clinic_member_status_id = 1
    AND (cm.regdate IS NULL OR cm.regdate <= :dataAsOf)
    AND COALESCE(pt.death, 'N') <> 'Y'
    AND pt.deathday IS NULL
)
SELECT p.test                                AS test,
       DATE_FORMAT(p.first_test, '%Y-%m')    AS first_ym,
       DATE_FORMAT(p.first_repeat, '%Y-%m')  AS repeat_ym,
       COUNT(*)                              AS n
FROM p
JOIN reg r
  ON r.hn = p.hn
 AND r.clinic = CASE WHEN p.test IN ('HBA1C', 'LDL')
                     THEN '${SCREENING_CLINIC_CODE.DM}'
                     ELSE '${SCREENING_CLINIC_CODE.HT}' END
GROUP BY 1, 2, 3
`;
