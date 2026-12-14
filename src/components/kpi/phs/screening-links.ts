/**
 * Bridges the screening dashboard (getScreeningKpi) into the PHS-KPI page:
 *  - village-breakdown links (props of VillageDetailButton) of the 11
 *    screening indicators: 7 open from the popup of the matching PHS-KPI row,
 *    4 (DM / HT / CX / BR) from the "extra" table
 *  - the extra rows DM / HT / CX / BR (hospital KPIs that are not PHS-KPIs)
 * Pure and server-safe; the page builds these on the server and passes the
 * small, aggregate-only objects to client components. Village data itself is
 * fetched only when a village dialog opens (/api/kpi/screening/villages,
 * login required).
 */
import { meetsTarget, SCREENING_INDICATORS, targetOperatorSign, type ScreeningStatusLabels } from "@/lib/kpi/screening-indicators";
import type { PhsStatus } from "@/lib/kpi/phs/types";
import type { RatioCode, ScreeningCode, ScreeningKpiResult, TargetOperator } from "@/lib/kpi/types";
import { INDICATOR_ROWS } from "../indicator-rows";
import type { AccentKey } from "../indicator-theme";

/** Props of VillageDetailButton (one screening indicator). */
export interface VillageLink {
  no: number;
  code: ScreeningCode;
  accent: AccentKey;
  title: string;
  fiscalYear: number;
  targetPercent: number;
  targetOperator: TargetOperator;
  periodLabel: string;
  denominatorFactor: number;
  statusLabels: ScreeningStatusLabels;
}

/** Status labels of the CKD5 village dialog / person list. */
export const CKD5_STATUS_LABELS: ScreeningStatusLabels = {
  screened: "รายใหม่",
  notScreened: "-",
  summary: { done: "รายใหม่", pending: "-" },
  dateHeader: "วันที่เป็นรายใหม่",
};

/** Hospital KPIs of the screening dashboard that are not PHS-KPIs. */
export const EXTRA_CODES = ["DM", "HT", "CX", "BR"] as const satisfies readonly RatioCode[];
export type ExtraCode = (typeof EXTRA_CODES)[number];

/**
 * One row of the "extra KPIs" table (aggregates only): the hospital's
 * DM / HT / CX / BR (ExtraCode) on /hospital, the district's HDC
 * indicators that are not PHS-KPIs on /district.
 */
export interface PhsExtraRow {
  no: number;
  code: string;
  title: string;
  subtitle: string;
  /** e.g. "≥ 90%". */
  criteria: string;
  periodLabel: string;
  note: string | null;
  a: number;
  b: number;
  /** A / B × 100; null when B is 0 or loading failed. */
  rate: number | null;
  status: PhsStatus;
  error: string | null;
  village: VillageLink | null;
  /** Definition of the result (A / B / source), shown in the district popup. */
  definition?: string;
}

const LOAD_ERROR = "ไม่สามารถดึงข้อมูลตัวชี้วัดนี้ได้";

function rowConfig(code: ScreeningCode) {
  return INDICATOR_ROWS.find((r) => r.code === code);
}

/** Village link of one screening code, or null when it has no usable data. */
export function villageLinkOf(
  screening: ScreeningKpiResult | null,
  code: ScreeningCode,
): VillageLink | null {
  const row = rowConfig(code);
  if (!screening || !row) return null;
  const base = { no: row.no, code, accent: row.accent, title: row.title, fiscalYear: screening.fiscalYear };
  if (code === "CKD5") {
    const red = screening.reduction.find((r) => r.code === "CKD5");
    if (!red || red.error) return null;
    return {
      ...base,
      targetPercent: red.targetPercent,
      targetOperator: red.targetOperator,
      periodLabel: red.periodLabel,
      denominatorFactor: 1,
      statusLabels: CKD5_STATUS_LABELS,
    };
  }
  const ind = screening.indicators.find((i) => i.code === code);
  if (!ind || ind.error) return null;
  return {
    ...base,
    targetPercent: ind.targetPercent,
    targetOperator: ind.targetOperator,
    periodLabel: ind.periodLabel,
    denominatorFactor: ind.denominatorFactor,
    statusLabels: SCREENING_INDICATORS[ind.code].statusLabels,
  };
}

/** PHS-KPI id -> village link, for the KPIs that reuse a screening indicator. */
export function phsVillageLinks(
  screening: ScreeningKpiResult | null,
  hospitalKeys: Record<string, string | undefined>,
): Record<string, VillageLink> {
  const links: Record<string, VillageLink> = {};
  for (const [id, key] of Object.entries(hospitalKeys)) {
    if (!key || !rowConfig(key as ScreeningCode)) continue;
    const link = villageLinkOf(screening, key as ScreeningCode);
    if (link) links[id] = link;
  }
  return links;
}

/** DM / HT / CX / BR rows (status = hospital result vs the screening target). */
export function buildExtraRows(screening: ScreeningKpiResult | null): PhsExtraRow[] {
  return EXTRA_CODES.map((code): PhsExtraRow => {
    const row = rowConfig(code);
    const meta = SCREENING_INDICATORS[code];
    const ind = screening?.indicators.find((i) => i.code === code);
    const failed = !ind || Boolean(ind.error);
    const operator = ind?.targetOperator ?? meta.targetOperator ?? ">=";
    const target = ind?.targetPercent ?? meta.targetPercent;
    const usable = !failed && ind.denominator > 0;
    return {
      no: row?.no ?? meta.no,
      code,
      title: row?.title ?? meta.shortName,
      subtitle: row?.subtitle ?? `${meta.population} ${meta.ageRange}`,
      criteria: `${targetOperatorSign(operator)} ${target}%`,
      periodLabel: ind?.periodLabel ?? "",
      note: ind?.note ?? null,
      a: failed ? 0 : ind.numerator,
      b: failed ? 0 : ind.denominator,
      rate: usable ? ind.percent : null,
      status: usable ? (meetsTarget(ind.percent, target, operator) ? "pass" : "fail") : "pending",
      error: failed ? (ind?.error ?? LOAD_ERROR) : null,
      village: villageLinkOf(screening, code),
    };
  });
}
