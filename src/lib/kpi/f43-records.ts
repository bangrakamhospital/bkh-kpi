import "server-only";

import type { RowDataPacket } from "mysql2";

import { query } from "@/lib/db/his";
import { F43_FILES } from "@/lib/kpi/f43-registry";
import { F43_EXPORT_LIMIT, F43_LIST_LIMIT, parseF43Range } from "@/lib/kpi/f43-range";

export { F43_EXPORT_LIMIT, F43_LIST_LIMIT };
import type { F43Range, F43RecordList, F43RecordRow } from "@/lib/kpi/f43-types";
import { todayIsoDate } from "@/lib/kpi/fiscal-year";
import { addDays } from "@/lib/kpi/overview-range";
import { type Num, num } from "@/lib/kpi/ppfs-common";
import { F43_QUERIES, F43_UNITS_SQL } from "@/lib/kpi/sql/f43-hosxp";

/**
 * Record list (drill-down) of one failing check of "ตรวจ 43 แฟ้ม" (/f43):
 * the HOSxP records behind a count, so staff can fix them in HOSxP and
 * resend the 43 files. Same date range / unit / condition as the count
 * (the SQL comes from the same spec: ./sql/f43-hosxp.ts), so the total
 * equals the count shown on the page.
 *
 * Patient-identifiable (HN): only for route handlers that already passed
 * requireSession() (/api/kpi/f43/records, /api/kpi/f43/export). Never
 * cached (no "use cache"); responses are `private, no-store`.
 * Columns: HN, date, VN/AN, unit, item and offending value only — no
 * name, CID, address or phone is ever selected.
 */

const ALL_UNITS = "*";
const IPD_UNIT = "IPD";

export interface F43RecordQuery {
  range: F43Range;
  unit: string;
  file: string;
  check: string;
}

export type F43RecordParse = { ok: true; value: F43RecordQuery } | { ok: false; error: string };

/**
 * Validates ?from=&to=&u=&file=&check= (range rules of the page; file and
 * check must exist in the registry; the unit must fit the file's scope).
 */
export function parseF43RecordQuery(params: URLSearchParams, today = todayIsoDate()): F43RecordParse {
  const parsed = parseF43Range(params.get("from") ?? undefined, params.get("to") ?? undefined, today);
  if (parsed.error !== undefined) return { ok: false, error: parsed.error };

  const unit = params.get("u") ?? ALL_UNITS;
  if (!/^[A-Za-z0-9*_-]{0,16}$/.test(unit)) return { ok: false, error: "หน่วยบริการไม่ถูกต้อง" };

  const fileCode = params.get("file") ?? "";
  const def = F43_FILES.find((f) => f.code === fileCode);
  if (!def?.query || !def.checks) return { ok: false, error: "ไม่พบแฟ้มนี้ หรือแฟ้มยังไม่รองรับ" };
  const checkId = params.get("check") ?? "";
  if (!def.checks.some((c) => c.id === checkId)) return { ok: false, error: "ไม่พบรายการตรวจนี้ในแฟ้ม" };

  if (def.scope === "ipd" && unit !== ALL_UNITS && unit !== IPD_UNIT) {
    return { ok: false, error: "แฟ้มผู้ป่วยในเลือกได้เฉพาะ ทุกหน่วยบริการ หรือ ผู้ป่วยใน" };
  }
  if (def.scope === "hospital" && unit !== ALL_UNITS) {
    return { ok: false, error: "แฟ้มนี้แยกหน่วยบริการไม่ได้ เลือก ทุกหน่วยบริการ" };
  }
  return { ok: true, value: { range: parsed.range, unit, file: fileCode, check: checkId } };
}

interface DetailRow extends RowDataPacket {
  r_hn: unknown;
  r_date: unknown;
  r_ref: unknown;
  r_dep: unknown;
  r_unit: unknown;
  r_item: unknown;
  r_val: unknown;
  r_n: Num;
}

function text(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (Buffer.isBuffer(v)) return v.toString("utf8");
  const s = String(v).trim();
  return s === "" ? null : s;
}

function unitNameOf(code: string, names: Record<string, string>): string {
  if (code === ALL_UNITS) return "ทุกหน่วยบริการ";
  if (code === IPD_UNIT) return "ผู้ป่วยใน (IPD ทุกหอ)";
  if (code === "") return "ไม่ระบุหน่วยบริการ";
  return names[code] ?? `หน่วย ${code}`;
}

/** Records of a validated query (parseF43RecordQuery), at most `limit` rows. */
export async function getF43Records(q: F43RecordQuery, limit: number): Promise<F43RecordList> {
  const def = F43_FILES.find((f) => f.code === q.file);
  const check = def?.checks?.find((c) => c.id === q.check);
  const sqlDef = F43_QUERIES.find((x) => x.key === def?.query);
  if (!def || !check || !sqlDef) throw new RangeError("unknown f43 file/check");

  const sqlId = check.sqlId ?? check.id;
  const byUnit = (def.scope === "unit" || def.scope === "unit-distinct") && q.unit !== ALL_UNITS;
  const sql = sqlDef.detail(sqlId, byUnit, limit);
  const cols = sqlDef.columns(sqlId);
  if (!sql || !cols) throw new RangeError("unknown f43 check sql");

  const params: Record<string, string> = { start: q.range.from, end: addDays(q.range.to, 1) };
  if (byUnit) params.unit = q.unit;

  const [rows, units] = await Promise.all([
    query<DetailRow>(sql, params),
    query<RowDataPacket & { code: string; name: string | null }>(F43_UNITS_SQL),
  ]);
  const names: Record<string, string> = {};
  for (const u of units) if (u.code) names[u.code] = u.name ?? u.code;

  const showUnit = def.scope === "unit" || def.scope === "ipd";
  const list: F43RecordRow[] = rows.map((r) => {
    const dep = text(r.r_dep) ?? "";
    return {
      hn: text(r.r_hn),
      date: text(r.r_date),
      ref: text(r.r_ref),
      unit: showUnit ? (text(r.r_unit) ?? unitNameOf(dep, names)) : null,
      item: text(r.r_item),
      value: text(r.r_val),
    };
  });
  const total = rows.length > 0 ? num(rows[0].r_n) : 0;

  return {
    range: q.range,
    unit: q.unit,
    unitName: unitNameOf(q.unit, names),
    file: { code: def.code, label: def.label ?? def.code, name: def.name, group: def.group },
    check: { id: check.id, label: check.label, severity: check.severity, what: check.what, fix: check.fix },
    columns: { ...cols, unit: showUnit },
    total,
    rows: list,
    limit,
    truncated: total > list.length,
  };
}

/** Short audit scope: unit and range (aggregate identifiers only). */
export function recordAuditScope(q: F43RecordQuery): string {
  return `${q.unit === "" ? "-" : q.unit}|${q.range.from}..${q.range.to}`;
}
