import "server-only";

import type { QueryParams } from "@/lib/db/read-only-pool";
import { hdcDateParam, HDC_UNIT_LIST, RESIDENTS_CTE } from "./hdc-common";

/**
 * PHS-KPI of /district computed from the district HDC database (`sub_hdc`,
 * 43 files) that have no tambon / village breakdown: DISTRICT TOTALS ONLY.
 * Every query returns ONE row `{ a, b }` (A = numerator, B = denominator);
 * `cid` is only used to join / de-duplicate inside SQL, never returned.
 * Verified with db-cli --conn 2 (FY2569 + FY2570, EXPLAIN + timing);
 * definitions and figures: docs/kpi/phs-kpi-district.md.
 *
 * Parameters are 'YYYYMMDD' strings (HDC columns are varchar):
 *  :periodStart  1 Oct of the fiscal year
 *  :dataAsOf     inclusive cutoff (today for the current year, else 30 Sep)
 * plus the per-KPI ones built by `params` from the period (never input).
 * Codes / drug names / unit lists are constants of this file.
 */

export interface HdcPhsContext {
  /** ISO 1 Oct of the fiscal year. */
  periodStart: string;
  /** ISO inclusive cutoff. */
  dataAsOf: string;
}

export const HDC_PHS_KEYS = [
  "DM_CONTROL",
  "HT_CONTROL",
  "DM_REMISSION",
  "MMR2",
  "STROKE_DEATH",
  "NEONATAL_DEATH",
  "HEARING",
  "PALLIATIVE_HOME",
  "REPEAT_HBA1C",
  "REPEAT_LDL",
  "REPEAT_CHOL",
  "REPEAT_TG",
] as const;
export type HdcPhsKey = (typeof HDC_PHS_KEYS)[number];

export interface HdcPhsSql {
  sql: string;
  params: (ctx: HdcPhsContext) => QueryParams;
}

/* -------------------------------- helpers -------------------------------- */

const DAY_MS = 86_400_000;

function addDays(isoDate: string, days: number): string {
  const t = Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS;
  return new Date(t).toISOString().slice(0, 10);
}

/** Same day `months` earlier (day clamped to the target month). */
function minusMonths(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const total = y * 12 + (m - 1) - months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

const base = (ctx: HdcPhsContext): QueryParams => ({
  periodStart: hdcDateParam(ctx.periodStart),
  dataAsOf: hdcDateParam(ctx.dataAsOf),
});

/** Repeat test = previous test of the same person 1..(REPEAT_DAYS - 1) days before. */
const REPEAT_DAYS = 90;

/* --------------------------- shared CTE pieces --------------------------- */

/** DM (E10–E14) / HT (I10–I15) ever recorded up to :dataAsOf (CHRONIC ∪ DIAGNOSIS). */
function diseaseCte(name: string, from: string, toExclusive: string): string {
  return `${name} AS (
  SELECT c.cid FROM chronic c
  WHERE c.chronic >= '${from}' AND c.chronic < '${toExclusive}' AND c.date_diag <= :dataAsOf
  UNION
  SELECT o.cid FROM diagnosis_opd o
  WHERE o.diagcode >= '${from}' AND o.diagcode < '${toExclusive}' AND o.date_serv <= :dataAsOf
  UNION
  SELECT i.cid FROM diagnosis_ipd i
  WHERE i.diagcode >= '${from}' AND i.diagcode < '${toExclusive}' AND LEFT(i.datetime_admit, 8) <= :dataAsOf
)`;
}

/** Numeric lab result (e.g. "6.8", "<5", "> 14"). */
const NUMERIC_RESULT = `l.labresult REGEXP '^[<>]?[ ]*[0-9]'`;
const LAB_VALUE = `CAST(REGEXP_REPLACE(l.labresult, '[^0-9.]', '') AS DECIMAL(6,2))`;

/* ------------------------------- KPI07.3 --------------------------------- */

/**
 * KPI07.3 DM with good glycaemic control. Persons.
 * B = residents (alive, typearea 1/3, district village) with E10–E14 in
 *     CHRONIC or DIAGNOSIS up to :dataAsOf.
 * A = in B, the LAST HbA1c (LABFU 0531601, any district unit) in the
 *     fiscal year < 7.0.
 */
const DM_CONTROL_SQL = `
${RESIDENTS_CTE},
${diseaseCte("dm", "E10", "E15")},
hb AS (
  SELECT l.cid, ${LAB_VALUE} AS v,
         ROW_NUMBER() OVER (PARTITION BY l.cid ORDER BY l.date_serv DESC, l.d_update DESC) AS rk
  FROM labfu l
  WHERE l.labtest = '0531601'
    AND l.date_serv >= :periodStart AND l.date_serv <= :dataAsOf
    AND ${NUMERIC_RESULT}
)
SELECT COUNT(*) AS b,
       COALESCE(SUM(h.v < 7), 0) AS a
FROM residents r
JOIN dm ON dm.cid = r.cid
LEFT JOIN hb h ON h.cid = r.cid AND h.rk = 1
`;

/* ------------------------------- KPI07.4 --------------------------------- */

/**
 * KPI07.4 HT with good BP control. Persons.
 * B = residents with I10–I15 in CHRONIC or DIAGNOSIS up to :dataAsOf.
 * A = in B, at least 2 days with a BP (SERVICE sbp/dbp, lowest of the day)
 *     in the fiscal year and the LAST 2 days both < 140 / < 90
 *     (HDC s_ht_control rule).
 */
const HT_CONTROL_SQL = `
${RESIDENTS_CTE},
${diseaseCte("ht", "I10", "I16")},
target AS (
  SELECT r.cid FROM residents r JOIN ht ON ht.cid = r.cid
),
bp AS (
  SELECT s.cid, s.date_serv, MIN(s.sbp + 0) AS sbp, MIN(s.dbp + 0) AS dbp
  FROM service s
  WHERE s.date_serv >= :periodStart AND s.date_serv <= :dataAsOf
    AND s.sbp + 0 > 0 AND s.dbp + 0 > 0 AND LENGTH(s.cid) = 32
  GROUP BY s.cid, s.date_serv
),
last2 AS (
  SELECT z.cid, SUM(z.sbp < 140 AND z.dbp < 90) AS ok, COUNT(*) AS n
  FROM (
    SELECT bp.cid, bp.sbp, bp.dbp,
           ROW_NUMBER() OVER (PARTITION BY bp.cid ORDER BY bp.date_serv DESC) AS k
    FROM bp
  ) z
  WHERE z.k <= 2
  GROUP BY z.cid
)
SELECT COUNT(*) AS b,
       COALESCE(SUM(l.n = 2 AND l.ok = 2), 0) AS a
FROM target t
LEFT JOIN last2 l ON l.cid = t.cid
`;

/* ------------------------------- KPI07.5 --------------------------------- */

/** Glucose-lowering drugs by name (DIDSTD is not mapped in sub_hdc). */
const DM_DRUG_REGEX =
  "metformin|glipizide|gliclazide|glibenclamide|glimepiride|pioglitazone|insulin|mixtard|actrapid|gliptin|gliflozin|acarbose|lantus|novomix|humulin";

/**
 * KPI07.5 type 2 DM in remission. Persons.
 * B = residents with DM (as 07.3) who received SPECIALPP 1I20 (NCD
 *     remission programme) in the fiscal year.
 * A = in B, last HbA1c of the year < 6.5 AND had a glucose-lowering drug
 *     (DRUG_OPD since :drugFrom = 6 months before the year) whose last
 *     dispensing before that test is >= 90 days earlier.
 */
const DM_REMISSION_SQL = `
${RESIDENTS_CTE},
${diseaseCte("dm", "E10", "E15")},
prog AS (
  SELECT DISTINCT s.cid FROM specialpp s
  WHERE s.ppspecial = '1I20'
    AND s.date_serv >= :periodStart AND s.date_serv <= :dataAsOf
),
target AS (
  SELECT r.cid FROM residents r
  JOIN dm ON dm.cid = r.cid
  JOIN prog ON prog.cid = r.cid
),
hb AS (
  SELECT l.cid, l.date_serv, ${LAB_VALUE} AS v,
         ROW_NUMBER() OVER (PARTITION BY l.cid ORDER BY l.date_serv DESC, l.d_update DESC) AS rk
  FROM labfu l
  JOIN target t ON t.cid = l.cid
  WHERE l.labtest = '0531601'
    AND l.date_serv >= :periodStart AND l.date_serv <= :dataAsOf
    AND ${NUMERIC_RESULT}
),
lowhb AS (
  SELECT cid, date_serv FROM hb WHERE rk = 1 AND v < 6.5
),
drug AS (
  SELECT d.cid, MAX(d.date_serv) AS last_drug
  FROM drug_opd d
  JOIN lowhb h ON h.cid = d.cid
  WHERE d.date_serv >= :drugFrom AND d.date_serv <= h.date_serv
    AND LOWER(d.dname) REGEXP '${DM_DRUG_REGEX}'
  GROUP BY d.cid
)
SELECT COUNT(*) AS b,
       COALESCE(SUM(dr.cid IS NOT NULL
           AND DATEDIFF(STR_TO_DATE(h.date_serv, '%Y%m%d'),
                        STR_TO_DATE(dr.last_drug, '%Y%m%d')) >= 90), 0) AS a
FROM target t
LEFT JOIN lowhb h ON h.cid = t.cid
LEFT JOIN drug dr ON dr.cid = t.cid
`;

/* -------------------------------- KPI09 ---------------------------------- */

/**
 * KPI09 MMR2 coverage of children under 3. Persons.
 * B = residents whose 2nd birthday falls in the fiscal year up to
 *     :dataAsOf (birth in [:birthFrom, :birthTo] = the period − 24 months).
 * A = in B, MMR (EPI vaccinetype 073) at any district unit up to :dataAsOf
 *     (EPI keeps the history).
 */
const MMR2_SQL = `
${RESIDENTS_CTE},
mmr AS (
  SELECT DISTINCT e.cid
  FROM epi e
  WHERE e.vaccinetype = '073' AND e.date_serv <= :dataAsOf
)
SELECT COUNT(*) AS b,
       COUNT(m.cid) AS a
FROM residents r
LEFT JOIN mmr m ON m.cid = r.cid
WHERE r.birth >= :birthFrom AND r.birth <= :birthTo
`;

/* -------------------------------- KPI14 ---------------------------------- */

/**
 * KPI14 stroke (I60–I64) in-hospital mortality. Discharges (episodes).
 * B = admissions of a district unit (in practice the hospital) DISCHARGED in
 *     the fiscal year whose principal diagnosis (diagtype 1) is I60–I64.
 *     No residence filter (hospital-level KPI, as the province).
 * A = in B, died: dischstatus 9 or dischtype 8 / 9 (referrals not counted).
 * Joined on the ADMISSION key (hospcode, pid, an).
 */
const STROKE_DEATH_SQL = `
SELECT COUNT(*) AS b,
       COALESCE(SUM(a.dischstatus = '9' OR a.dischtype IN ('8', '9')), 0) AS a
FROM admission a
JOIN (
  SELECT DISTINCT d.hospcode, d.pid, d.an
  FROM diagnosis_ipd d
  WHERE d.diagtype = '1' AND d.diagcode >= 'I60' AND d.diagcode < 'I65'
) px ON px.hospcode = a.hospcode AND px.pid = a.pid AND px.an = a.an
WHERE a.hospcode IN (${HDC_UNIT_LIST})
  AND a.datetime_disch >= :periodStart
  AND LEFT(a.datetime_disch, 8) <= :dataAsOf
`;

/* -------------------------------- KPI16 ---------------------------------- */

/**
 * KPI16 neonatal mortality (death within 28 days). Persons, per 1,000.
 * B = babies in NEWBORN (any district unit) born in the fiscal year.
 * A = in B, died (DEATH, any district unit) 0–28 days after birth.
 */
const NEONATAL_DEATH_SQL = `
WITH nb AS (
  SELECT n.cid, MIN(n.bdate) AS bdate
  FROM newborn n
  WHERE n.bdate >= :periodStart AND n.bdate <= :dataAsOf AND LENGTH(n.cid) = 32
  GROUP BY n.cid
),
dd AS (
  SELECT d.cid, MIN(d.ddeath) AS ddeath
  FROM death d
  WHERE d.ddeath >= :periodStart AND LENGTH(d.cid) = 32
  GROUP BY d.cid
)
SELECT COUNT(*) AS b,
       COUNT(CASE WHEN DATEDIFF(dd.ddeath, nb.bdate) BETWEEN 0 AND 28 THEN 1 END) AS a
FROM nb
LEFT JOIN dd ON dd.cid = nb.cid
`;

/* -------------------------------- KPI17 ---------------------------------- */

/** ICD-9-CM hearing screening (OAE / AABR) procedures. */
const HEARING_PROCEDURES = "'9541','9542','9543','9546','9547','2031'";

/**
 * KPI17 newborn hearing screening. Persons.
 * B = babies born in the fiscal year AT a district unit (NEWBORN.bhosp).
 * A = in B, a hearing screening procedure (PROCEDURE_IPD / _OPD) at any
 *     district unit.
 */
const HEARING_SQL = `
WITH nb AS (
  SELECT n.cid
  FROM newborn n
  WHERE n.bdate >= :periodStart AND n.bdate <= :dataAsOf AND LENGTH(n.cid) = 32
  GROUP BY n.cid
  HAVING SUM(n.bhosp IN (${HDC_UNIT_LIST})) > 0
),
hearing AS (
  SELECT p.cid FROM procedure_ipd p
  WHERE p.procedcode IN (${HEARING_PROCEDURES}) AND p.datetime_admit >= :periodStart
  UNION
  SELECT p.cid FROM procedure_opd p
  WHERE p.procedcode IN (${HEARING_PROCEDURES}) AND p.date_serv >= :periodStart
)
SELECT COUNT(*) AS b,
       COUNT(h.cid) AS a
FROM nb
LEFT JOIN hearing h ON h.cid = nb.cid
`;

/* ------------------------------- KPI18.4 --------------------------------- */

/**
 * KPI18.4 palliative patients with continuous home care. Persons.
 * B = persons with Z51.5 (OPD / IPD, any district unit) in the fiscal year.
 * A = in B, a home service on / after the first Z51.5: SERVICE servplace 2
 *     (outside the unit) or COMMUNITY_SERVICE 1A* (home visit).
 */
const PALLIATIVE_HOME_SQL = `
WITH pal AS (
  SELECT x.cid, MIN(x.d) AS first_dx FROM (
    SELECT o.cid, o.date_serv AS d FROM diagnosis_opd o
    WHERE o.diagcode = 'Z515' AND o.date_serv >= :periodStart AND o.date_serv <= :dataAsOf
    UNION ALL
    SELECT i.cid, LEFT(i.datetime_admit, 8) FROM diagnosis_ipd i
    WHERE i.diagcode = 'Z515' AND i.datetime_admit >= :periodStart
      AND LEFT(i.datetime_admit, 8) <= :dataAsOf
  ) x
  WHERE LENGTH(x.cid) = 32
  GROUP BY x.cid
),
home_care AS (
  SELECT y.cid, MAX(y.d) AS last_home FROM (
    SELECT s.cid, s.date_serv AS d FROM service s
    WHERE s.servplace = '2' AND s.date_serv >= :periodStart AND s.date_serv <= :dataAsOf
    UNION ALL
    SELECT c.cid, c.date_serv FROM community_service c
    WHERE c.comservice LIKE '1A%' AND c.date_serv >= :periodStart AND c.date_serv <= :dataAsOf
  ) y
  GROUP BY y.cid
)
SELECT COUNT(*) AS b,
       COALESCE(SUM(h.last_home >= p.first_dx), 0) AS a
FROM pal p
LEFT JOIN home_care h ON h.cid = p.cid
`;

/* ---------------------------- KPI26.1 / 26.2 ----------------------------- */

/**
 * Tests of :labtest (one per unit × person × day with a numeric result) done
 * at a district unit from :lookbackStart (90 days before the year, so a
 * repeat early in the year sees the previous test); gap = days since the
 * previous test of the same person at ANY unit.
 */
const TEST_GAPS = `
test AS (
  SELECT l.hospcode, l.cid, l.date_serv
  FROM labfu l
  WHERE l.labtest = :labtest
    AND l.date_serv >= :lookbackStart AND l.date_serv <= :dataAsOf
    AND ${NUMERIC_RESULT}
    AND LENGTH(l.cid) = 32
  GROUP BY l.hospcode, l.cid, l.date_serv
)`;

const GAP_COLUMN = `DATEDIFF(t.date_serv, LAG(t.date_serv) OVER (PARTITION BY t.cid ORDER BY t.date_serv, t.hospcode))`;

/**
 * KPI26.1 / 26.2 repeat HbA1c / LDL within 90 days in DM patients. TESTS
 * (the provincial definition, not persons).
 * B = tests in the fiscal year of persons in CHRONIC E10–E14 who also have
 *     an E10–E14 OPD diagnosis in the fiscal year.
 * A = in B, tests 1–89 days after the previous test of the same person.
 */
const REPEAT_DM_SQL = `
WITH dm AS (
  SELECT c.cid
  FROM (SELECT DISTINCT cid FROM chronic
        WHERE chronic >= 'E10' AND chronic < 'E15' AND LENGTH(cid) = 32) c
  JOIN (SELECT DISTINCT cid FROM diagnosis_opd
        WHERE diagcode >= 'E10' AND diagcode < 'E15'
          AND date_serv >= :periodStart AND date_serv <= :dataAsOf) x ON x.cid = c.cid
),
${TEST_GAPS},
gap AS (
  SELECT t.date_serv, ${GAP_COLUMN} AS gap_days
  FROM test t
  JOIN dm ON dm.cid = t.cid
)
SELECT COUNT(*) AS b,
       COALESCE(SUM(g.gap_days BETWEEN 1 AND ${REPEAT_DAYS - 1}), 0) AS a
FROM gap g
WHERE g.date_serv >= :periodStart
`;

/* ---------------------------- KPI26.6 / 26.7 ----------------------------- */

/**
 * KPI26.6 / 26.7 repeat Cholesterol / Triglycerides within 90 days. TESTS of
 * EVERY person served (the provincial definition, not HT patients only).
 * B = tests in the fiscal year; A = tests 1–89 days after the previous one.
 */
const REPEAT_ALL_SQL = `
WITH ${TEST_GAPS.trimStart()},
gap AS (
  SELECT t.date_serv, ${GAP_COLUMN} AS gap_days
  FROM test t
)
SELECT COUNT(*) AS b,
       COALESCE(SUM(g.gap_days BETWEEN 1 AND ${REPEAT_DAYS - 1}), 0) AS a
FROM gap g
WHERE g.date_serv >= :periodStart
`;

const repeatParams =
  (labtest: string) =>
  (ctx: HdcPhsContext): QueryParams => ({
    ...base(ctx),
    lookbackStart: hdcDateParam(addDays(ctx.periodStart, -REPEAT_DAYS)),
    labtest,
  });

/* --------------------------------- map ----------------------------------- */

export const HDC_PHS_SQL: Readonly<Record<HdcPhsKey, HdcPhsSql>> = {
  DM_CONTROL: { sql: DM_CONTROL_SQL, params: base },
  HT_CONTROL: { sql: HT_CONTROL_SQL, params: base },
  DM_REMISSION: {
    sql: DM_REMISSION_SQL,
    params: (ctx) => ({ ...base(ctx), drugFrom: hdcDateParam(minusMonths(ctx.periodStart, 6)) }),
  },
  MMR2: {
    sql: MMR2_SQL,
    params: (ctx) => ({
      dataAsOf: hdcDateParam(ctx.dataAsOf),
      birthFrom: hdcDateParam(minusMonths(ctx.periodStart, 24)),
      birthTo: hdcDateParam(minusMonths(ctx.dataAsOf, 24)),
    }),
  },
  STROKE_DEATH: { sql: STROKE_DEATH_SQL, params: base },
  NEONATAL_DEATH: { sql: NEONATAL_DEATH_SQL, params: base },
  HEARING: { sql: HEARING_SQL, params: base },
  PALLIATIVE_HOME: { sql: PALLIATIVE_HOME_SQL, params: base },
  REPEAT_HBA1C: { sql: REPEAT_DM_SQL, params: repeatParams("0531601") },
  REPEAT_LDL: { sql: REPEAT_DM_SQL, params: repeatParams("0541402") },
  REPEAT_CHOL: { sql: REPEAT_ALL_SQL, params: repeatParams("0541602") },
  REPEAT_TG: { sql: REPEAT_ALL_SQL, params: repeatParams("0546602") },
};
