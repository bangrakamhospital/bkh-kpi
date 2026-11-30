import "server-only";

import type { QueryParams } from "@/lib/db/read-only-pool";
import {
  hdcDateParam,
  HDC_UNIT_CODE,
  HDC_UNIT_LIST,
  RESIDENTS_CTE,
  type HdcScreeningSqlContext,
} from "./hdc-common";
import { minusYears, sqlCodeList } from "./screening-common";

/**
 * Vulnerable groups of /district/center/map (HDC 43 files ONLY, `sub_hdc`).
 * Aggregates only. Verified with db-cli --conn 2 (2026-11-30).
 * Definitions and figures: docs/kpi/district-vulnerable.md.
 */

const ADL_INDEPENDENT = "1B1280";
const ADL_HOMEBOUND = "1B1281";
const ADL_BEDBOUND = "1B1282";
/**
 * Exactly the three ADL results: 1B1283–1B1285 are urinary incontinence,
 * so never LIKE '1B128%'. The codes sort by severity, so MAX(date + code)
 * = latest result, same-day ties to the more severe one.
 */
const ADL_CODES = [ADL_INDEPENDENT, ADL_HOMEBOUND, ADL_BEDBOUND] as const;
const ADL_LIST = sqlCodeList(ADL_CODES);
const ADL_FOUND_LIST = sqlCodeList([ADL_HOMEBOUND, ADL_BEDBOUND]);
const ADL_MIN_AGE = 60;

/**
 * Per village × responsible unit. DISABILITY is a registry (no FY filter):
 * a row is skipped only when date_detect is a real date after :dataAsOf
 * (placeholders such as 18991230 are kept). The ADL result is a correlated
 * subquery on (cid, date_serv), see ./district-ppbasic-hdc. ~4.4 s.
 * -> rows { vid, hospcode, residents, assessed, homebound, bedbound,
 *           disabled, total } (total = people in >= 1 group).
 */
export const DISTRICT_VULNERABLE_SQL = {
  sql: `${RESIDENTS_CTE},
disabled AS (
  SELECT DISTINCT d.cid
  FROM disability d
  WHERE LENGTH(d.cid) = 32
    AND NOT (
      d.date_detect REGEXP '^[0-9]{8}$'
      AND STR_TO_DATE(d.date_detect, '%Y%m%d') IS NOT NULL
      AND d.date_detect > :dataAsOf
    )
),
status AS (
  SELECT r.vid,
         ${HDC_UNIT_CODE("r.hospcode")} AS hospcode,
         CASE
           WHEN r.nation = '099' AND r.birth >= '19000101' AND r.birth <= :birthOnOrBefore
           THEN (
             SELECT SUBSTRING(MAX(CONCAT(s.date_serv, s.ppspecial)), 9)
             FROM specialpp s
             WHERE s.cid = r.cid
               AND s.date_serv >= :countFrom
               AND s.date_serv <= :dataAsOf
               AND s.ppspecial IN (${ADL_LIST})
           )
         END AS adl,
         (d.cid IS NOT NULL) AS is_disabled
  FROM residents r
  LEFT JOIN disabled d ON d.cid = r.cid
)
SELECT vid,
       hospcode,
       COUNT(*) AS residents,
       SUM(adl IS NOT NULL) AS assessed,
       SUM(COALESCE(adl = '${ADL_HOMEBOUND}', 0)) AS homebound,
       SUM(COALESCE(adl = '${ADL_BEDBOUND}', 0)) AS bedbound,
       SUM(is_disabled) AS disabled,
       SUM(is_disabled OR COALESCE(adl IN (${ADL_FOUND_LIST}), 0)) AS total
FROM status
GROUP BY vid, hospcode
`,
  buildParams: (ctx: HdcScreeningSqlContext): QueryParams => ({
    countFrom: hdcDateParam(ctx.countFrom),
    dataAsOf: hdcDateParam(ctx.dataAsOf),
    birthOnOrBefore: hdcDateParam(minusYears(ctx.periodStart, ADL_MIN_AGE)),
  }),
};

/** District units with any ADL result in the period. -> rows { hospcode }. ~0.1 s. */
export const DISTRICT_ADL_UNITS_SQL = {
  sql: `
SELECT DISTINCT ${HDC_UNIT_CODE("s.hospcode")} AS hospcode
FROM specialpp s
WHERE s.ppspecial IN (${ADL_LIST})
  AND s.date_serv >= :countFrom
  AND s.date_serv <= :dataAsOf
HAVING hospcode IN (${HDC_UNIT_LIST})
`,
  buildParams: (ctx: HdcScreeningSqlContext): QueryParams => ({
    countFrom: hdcDateParam(ctx.countFrom),
    dataAsOf: hdcDateParam(ctx.dataAsOf),
  }),
};

/**
 * District units that ever sent DISABILITY, with the last record update.
 * -> rows { hospcode, last_update ('YYYYMMDD') }. No parameters. ~10 ms.
 */
export const DISTRICT_DISABILITY_UNITS_SQL = `
SELECT ${HDC_UNIT_CODE("d.hospcode")} AS hospcode,
       LEFT(MAX(d.d_update), 8) AS last_update
FROM disability d
GROUP BY 1
HAVING hospcode IN (${HDC_UNIT_LIST})
`;
