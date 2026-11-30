import "server-only";

import type { QueryParams } from "@/lib/db/read-only-pool";
import { HDC_ELDERLY_DEPRESSION_CODES } from "./district-ppbasic-hdc";
import {
  hdcDateParam,
  HDC_UNIT_CODE,
  HDC_UNIT_LIST,
  RESIDENTS_CTE,
  targetCte,
  type HdcScreeningSqlContext,
} from "./hdc-common";
import { minusYears, sqlCodeList } from "./screening-common";

/**
 * Elderly screening (/district/center/elderly, checklist item 9) from the
 * SPECIALPP file of HDC ONLY (`sub_hdc`). Code meanings were read from
 * HOSxP pp_special_type (dictionary only, no HOSxP data). Definitions and
 * FY2569 figures: docs/kpi/district-center.md.
 *
 * Target: Thai residents aged 60+ on 1 Oct (= ELDERLY_DEPRESSION of
 *   ./district-ppbasic-hdc).
 * Done:   a code of the domain in [:countFrom, :dataAsOf] at any unit,
 *   matched by CID inside SQL; each person counts once per domain.
 *
 * Codes are explicit lists, never LIKE: 1B1283–1B1285 are urinary
 * incontinence, not ADL, and 1B1270–1272 (knee) / 1B1273–1275 (long-term
 * care) are two tests. 1B1279 (either of them) counts in neither.
 * Cancelled codes (1B1249, 1B1259, 1B1283, "1B12x" headings) are not used.
 */

interface ElderlyDomain {
  /** All codes that count as "screened" (incl. unspecified results). */
  codes: readonly string[];
  /**
   * Assessable results by severity, least severe first (index = severity).
   * Unspecified codes are in none. Only for domains with findings.
   */
  results?: readonly (readonly string[])[];
}

/** ADL result codes: ติดสังคม (12–20), ติดบ้าน (5–11), ติดเตียง (0–4). */
export const ADL_RESULT_CODES = [["1B1280"], ["1B1281"], ["1B1282"]] as const;

export type ElderlyDomainCode =
  | "ADL"
  | "FALL"
  | "COGNITION"
  | "DEPRESSION"
  | "INCONTINENCE"
  | "KNEE"
  | "VISION"
  | "EYE"
  | "ORAL"
  | "LTC"
  | "CVD";

export const ELDERLY_DOMAINS: Readonly<Record<ElderlyDomainCode, ElderlyDomain>> = {
  ADL: {
    codes: ["1B1280", "1B1281", "1B1282", "1B1289"],
    results: ADL_RESULT_CODES,
  },
  FALL: {
    codes: ["1B1200", "1B1201", "1B1202", "1B1203", "1B1209"],
    results: [["1B1200"], ["1B1201", "1B1202", "1B1203"]],
  },
  COGNITION: {
    codes: ["1B1220", "1B1221", "1B1223", "1B1224", "1B1225", "1B1226", "1B1229"],
    results: [
      ["1B1220", "1B1224"],
      ["1B1221", "1B1223", "1B1225", "1B1226"],
    ],
  },
  DEPRESSION: {
    codes: HDC_ELDERLY_DEPRESSION_CODES,
    results: [["1B0280"], ["1B0281"]],
  },
  INCONTINENCE: {
    codes: ["1B1284", "1B1285"],
    results: [["1B1284"], ["1B1285"]],
  },
  KNEE: {
    codes: ["1B1270", "1B1271", "1B1272"],
    results: [["1B1270"], ["1B1271", "1B1272"]],
  },
  VISION: {
    codes: ["1B1240", "1B1241", "1B1242", "1B1243", "1B1244", "1B1245"],
  },
  EYE: {
    codes: [
      "1B1250", "1B1251", "1B1252", "1B1253", "1B1254",
      "1B1255", "1B1256", "1B1257", "1B1258",
    ],
  },
  ORAL: {
    codes: ["1B1260", "1B1261", "1B1262", "1B1263", "1B1264", "1B1269"],
  },
  LTC: { codes: ["1B1273", "1B1274", "1B1275"] },
  CVD: {
    codes: ["1B1230", "1B1231", "1B1232", "1B1234", "1B1235", "1B1239"],
  },
};

export const ELDERLY_DOMAIN_CODES = Object.keys(
  ELDERLY_DOMAINS,
) as ElderlyDomainCode[];

export type ElderlyFindingCode =
  | "ADL_HOMEBOUND"
  | "ADL_BEDBOUND"
  | "FALL_RISK"
  | "COGNITION_ABNORMAL"
  | "DEPRESSION_POSITIVE"
  | "INCONTINENCE_PROBLEM"
  | "KNEE_ABNORMAL";

/**
 * Findings: people whose LATEST assessable result has this severity. There
 * is deliberately no "normal" / ติดสังคม finding: the rest of the assessed
 * people would reveal a suppressed count.
 */
export const ELDERLY_FINDINGS: Readonly<
  Record<ElderlyFindingCode, { domain: ElderlyDomainCode; severity: number }>
> = {
  ADL_HOMEBOUND: { domain: "ADL", severity: 1 },
  ADL_BEDBOUND: { domain: "ADL", severity: 2 },
  FALL_RISK: { domain: "FALL", severity: 1 },
  COGNITION_ABNORMAL: { domain: "COGNITION", severity: 1 },
  DEPRESSION_POSITIVE: { domain: "DEPRESSION", severity: 1 },
  INCONTINENCE_PROBLEM: { domain: "INCONTINENCE", severity: 1 },
  KNEE_ABNORMAL: { domain: "KNEE", severity: 1 },
};

export const ELDERLY_FINDING_CODES = Object.keys(
  ELDERLY_FINDINGS,
) as ElderlyFindingCode[];

/**
 * Aggregate over one person's SPECIALPP rows (alias `s`): the latest
 * assessable result as 'YYYYMMDD' + severity digit (NULL = none). MAX of
 * that string = latest date, and the more severe result on the same day.
 * RIGHT(…, 1) is the severity.
 */
export const latestResultSql = (
  results: readonly (readonly string[])[],
): string => `MAX(CASE${results
  .map(
    (codes, severity) => `
           WHEN s.ppspecial IN (${sqlCodeList(codes)}) THEN CONCAT(s.date_serv, '${severity}')`,
  )
  .join("")}
         END)`;

const ALL_CODES = ELDERLY_DOMAIN_CODES.flatMap((c) => [
  ...ELDERLY_DOMAINS[c].codes,
]);

const RESULT_DOMAINS = ELDERLY_DOMAIN_CODES.filter(
  (c) => ELDERLY_DOMAINS[c].results !== undefined,
);

const col = (code: string) => code.toLowerCase();

const IN_FY_WHERE = `s.date_serv >= :countFrom
   AND s.date_serv <= :dataAsOf`;

const dateParams = (ctx: HdcScreeningSqlContext): QueryParams => ({
  countFrom: hdcDateParam(ctx.countFrom),
  dataAsOf: hdcDateParam(ctx.dataAsOf),
});

/**
 * -> rows { vid, hospcode, target, <domain> = people screened,
 *    <domain>_n = people with an assessable result, <finding> = found }
 * (lower-case columns). The finding columns are EXACT and per village:
 * server only, the loader suppresses them (../small-cell) before anything
 * leaves it.
 */
export const DISTRICT_ELDERLY_SQL = {
  sql: `${RESIDENTS_CTE},${targetCte("target", {
    maxAge: false,
    female: false,
    thaiOnly: true,
    excludeKnown: false,
  })},
per_person AS (
  SELECT t.cid, t.vid, t.hospcode,
         ${ELDERLY_DOMAIN_CODES.map(
           (c) =>
             `COALESCE(MAX(s.ppspecial IN (${sqlCodeList(ELDERLY_DOMAINS[c].codes)})), 0) AS ${col(c)}`,
         ).join(`,
         `)},
         ${RESULT_DOMAINS.map(
           (c) =>
             `${latestResultSql(ELDERLY_DOMAINS[c].results ?? [])} AS ${col(c)}_last`,
         ).join(`,
         `)}
  FROM target t
  LEFT JOIN specialpp s
    ON s.cid = t.cid
   AND ${IN_FY_WHERE}
   AND s.ppspecial IN (${sqlCodeList(ALL_CODES)})
  GROUP BY t.cid, t.vid, t.hospcode
)
SELECT p.vid AS vid,
       ${HDC_UNIT_CODE("p.hospcode")} AS hospcode,
       COUNT(*) AS target,
       ${[
         ...ELDERLY_DOMAIN_CODES.map((c) => `SUM(p.${col(c)}) AS ${col(c)}`),
         ...RESULT_DOMAINS.map((c) => `COUNT(p.${col(c)}_last) AS ${col(c)}_n`),
         ...ELDERLY_FINDING_CODES.map((f) => {
           const { domain, severity } = ELDERLY_FINDINGS[f];
           return `COALESCE(SUM(RIGHT(p.${col(domain)}_last, 1) = '${severity}'), 0) AS ${col(f)}`;
         }),
       ].join(`,
       `)}
FROM per_person p
GROUP BY 1, 2
`,
  buildParams: (ctx: HdcScreeningSqlContext): QueryParams => ({
    ...dateParams(ctx),
    birthOnOrBefore: hdcDateParam(minusYears(ctx.periodStart, 60)),
  }),
};

/** A unit that sent fewer rows than this has only stray codes. */
export const ELDERLY_REPORTING_MIN_ROWS = 10;

/**
 * Units that send each domain (5-digit SENDING unit with enough rows,
 * any age / address, so stray codes do not count). Says nothing about
 * results. -> rows { domain, units }. (COUNT(DISTINCT cid) gives the same
 * FY2569 units but takes 4-5 s instead of 0.5 s.)
 */
export const DISTRICT_ELDERLY_UNITS_SQL = {
  sql: `
SELECT u.domain AS domain, COUNT(*) AS units
FROM (
  SELECT CASE${ELDERLY_DOMAIN_CODES.map(
    (c) => `
           WHEN s.ppspecial IN (${sqlCodeList(ELDERLY_DOMAINS[c].codes)}) THEN '${c}'`,
  ).join("")}
         END AS domain,
         ${HDC_UNIT_CODE("s.hospcode")} AS unit
  FROM specialpp s
  WHERE ${IN_FY_WHERE}
   AND s.ppspecial IN (${sqlCodeList(ALL_CODES)})
  GROUP BY 1, 2
  HAVING COUNT(*) >= ${ELDERLY_REPORTING_MIN_ROWS}
     AND unit IN (${HDC_UNIT_LIST})
) u
GROUP BY u.domain
`,
  buildParams: dateParams,
};
