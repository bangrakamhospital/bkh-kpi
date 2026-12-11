/**
 * Shape checks for the provincial KPI site (kpi.plkhealth.go.th) responses.
 * Pure (no I/O). Every value is copied field by field into our own types
 * (whitelist): fields we do not know - in particular the responsible
 * person `ssj_pm` - are never kept. A response that does not match is
 * rejected as a whole, so a changed API never overwrites a good snapshot.
 *
 * GET /api/kpi/database?moneyYear=2569
 *   { success: true, data: [{ id, name, evaluation_criteria, condition,
 *     target_result, rate_formula, excellence, area_level, ssj_department,
 *     kpi_type, ... }], moneyYear, ... }
 * GET /api/kpi/report?moneyYear=2569&kpiId=KPI14
 *   { reports: [{ area_name, kpi_target, result_oct .. result_sep,
 *     sum_result, rate, status }] }   (one row per district)
 */
import type {
  PhsCondition,
  PhsFormula,
  PhsStatus,
  ProvinceKpiMeta,
  ProvinceReport,
} from "./types";

/** District name of this hospital in the province's reports. */
export const PROVINCE_AREA_NAME = "บางระกำ";
/** area_level of the KPIs evaluated per district (the 46 of this page). */
export const DISTRICT_LEVEL = "อำเภอ";

/** Report month keys, fiscal order (Oct -> Sep). */
export const REPORT_MONTH_KEYS = [
  "result_oct",
  "result_nov",
  "result_dec",
  "result_jan",
  "result_feb",
  "result_mar",
  "result_apr",
  "result_may",
  "result_jun",
  "result_jul",
  "result_aug",
  "result_sep",
] as const;

const KPI_ID_RE = /^KPI\d{2}(\.\d{1,2}){0,2}$/;
const MAX_TEXT = 1000;
const MAX_KPIS = 300;

export class ProvinceShapeError extends Error {
  override name = "ProvinceShapeError";
}

const TYPE_LABELS: Record<string, string> = {
  KPI: "ตัวชี้วัดจังหวัด",
  KPR: "ตัวชี้วัดตรวจราชการ",
  PA: "ตัวชี้วัดตามคำรับรองการปฏิบัติราชการ",
};

const FORMULAS: Record<string, PhsFormula> = {
  "{A}/{B}x100": "A/B*100",
  "{A}/{B}x1000": "A/B*1000",
  "{A}/{B}x100000": "A/B*100000",
  "({B}-{A})/{B}x100": "(B-A)/B*100",
  "({A}-{B})/{B}x100": "(A-B)/B*100",
  "{B}/{A}": "B/A",
};

const CONDITIONS: readonly PhsCondition[] = [">=", ">", "<", "<="];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Single-line, trimmed, length-limited text (control chars removed). */
export function cleanText(v: unknown): string {
  if (typeof v !== "string") return "";
  return v
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TEXT);
}

function toNumberOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.trim()) : NaN;
  return Number.isFinite(n) ? n : null;
}

export function normaliseFormula(raw: unknown): PhsFormula {
  const key = typeof raw === "string" ? raw.replace(/\s+/g, "") : "";
  return FORMULAS[key] ?? "A/B*100";
}

export function normaliseCondition(raw: unknown): PhsCondition | null {
  const v = typeof raw === "string" ? raw.trim() : "";
  return (CONDITIONS as readonly string[]).includes(v) ? (v as PhsCondition) : null;
}

export function typeLabels(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  return raw
    .split(",")
    .map((t) => TYPE_LABELS[t.trim()])
    .filter((t): t is string => Boolean(t));
}

export function normaliseStatus(raw: unknown): PhsStatus | null {
  const v = cleanText(raw);
  if (v === "ผ่าน") return "pass";
  if (v === "ไม่ผ่าน") return "fail";
  if (v === "") return null;
  return "pending";
}

/** Parses GET /api/kpi/database. @throws ProvinceShapeError */
export function parseDatabase(body: unknown, fiscalYear: number): ProvinceKpiMeta[] {
  if (!isRecord(body) || body.success !== true || !Array.isArray(body.data)) {
    throw new ProvinceShapeError("database: unexpected envelope");
  }
  if (body.moneyYear !== undefined && Number(body.moneyYear) !== fiscalYear) {
    throw new ProvinceShapeError("database: fiscal year mismatch");
  }
  if (body.data.length === 0 || body.data.length > MAX_KPIS) {
    throw new ProvinceShapeError("database: unexpected row count");
  }
  const seen = new Set<string>();
  return body.data.map((row): ProvinceKpiMeta => {
    if (!isRecord(row)) throw new ProvinceShapeError("database: row is not an object");
    const id = cleanText(row.id);
    if (!KPI_ID_RE.test(id) || seen.has(id)) {
      throw new ProvinceShapeError("database: invalid or duplicate id");
    }
    seen.add(id);
    const name = cleanText(row.name);
    const condition = normaliseCondition(row.condition);
    const target = toNumberOrNull(row.target_result);
    if (!name || !condition || target === null) {
      throw new ProvinceShapeError("database: missing name / condition / target");
    }
    return {
      id,
      name,
      criteria: cleanText(row.evaluation_criteria),
      condition,
      target,
      formula: normaliseFormula(row.rate_formula),
      excellence: cleanText(row.excellence),
      areaLevel: cleanText(row.area_level),
      department: cleanText(row.ssj_department),
      types: typeLabels(row.kpi_type),
    };
  });
}

/**
 * Parses GET /api/kpi/report and returns the row of PROVINCE_AREA_NAME,
 * or null when the province has no row for the district (not reported).
 * @throws ProvinceShapeError
 */
export function parseReport(body: unknown): ProvinceReport | null {
  if (!isRecord(body) || !Array.isArray(body.reports)) {
    throw new ProvinceShapeError("report: unexpected envelope");
  }
  for (const row of body.reports) {
    if (!isRecord(row)) throw new ProvinceShapeError("report: row is not an object");
  }
  const row = (body.reports as Record<string, unknown>[]).find(
    (r) => cleanText(r.area_name) === PROVINCE_AREA_NAME,
  );
  if (!row) return null;
  return {
    b: toNumberOrNull(row.kpi_target),
    months: REPORT_MONTH_KEYS.map((k) => toNumberOrNull(row[k])),
    a: toNumberOrNull(row.sum_result),
    rate: toNumberOrNull(row.rate),
    status: normaliseStatus(row.status),
  };
}

/** Re-validates a stored snapshot (jsonb) before use. */
export function isProvinceReport(v: unknown): v is ProvinceReport {
  if (!isRecord(v) || !Array.isArray(v.months) || v.months.length !== 12) return false;
  const numOrNull = (x: unknown) => x === null || (typeof x === "number" && Number.isFinite(x));
  return (
    numOrNull(v.b) &&
    numOrNull(v.a) &&
    numOrNull(v.rate) &&
    v.months.every(numOrNull) &&
    (v.status === null || v.status === "pass" || v.status === "fail" || v.status === "pending")
  );
}

export function isProvinceKpiMeta(v: unknown): v is ProvinceKpiMeta {
  return (
    isRecord(v) &&
    typeof v.id === "string" &&
    KPI_ID_RE.test(v.id) &&
    typeof v.name === "string" &&
    typeof v.criteria === "string" &&
    normaliseCondition(v.condition) !== null &&
    typeof v.target === "number" &&
    typeof v.formula === "string" &&
    Object.values(FORMULAS).includes(v.formula as PhsFormula) &&
    typeof v.excellence === "string" &&
    typeof v.areaLevel === "string" &&
    typeof v.department === "string" &&
    Array.isArray(v.types) &&
    v.types.every((t) => typeof t === "string")
  );
}
