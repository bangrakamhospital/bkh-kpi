import "server-only";

import { erpQuery, withErpTransaction, type Queryable } from "@/lib/erp/db";
import type { StrategyVersionInfo } from "@/lib/kpi/strategy-import-types";
import type { StrategyDashboardData } from "@/lib/kpi/strategy-types";

/**
 * Versions of the strategy & HA dataset (/strategy) in PostgreSQL
 * (table erp.strategy_dataset, migration 003). Every import / restore is
 * a new row; exactly one row (or none) is active and shown on the page.
 * History is never rewritten: only `active` is ever updated, rows are
 * never deleted (enforced by grants + trigger).
 *
 * `data` is StrategyDashboardData WITHOUT `source` (the page fills
 * `source` from the row). Aggregates only; file contents are never
 * stored, only the uploaded file names.
 *
 * Errors: ErpConfigError (not configured) / ErpDbError (SQLSTATE only).
 */

/** The stored dataset (no `source`). */
export type StoredStrategyData = Omit<StrategyDashboardData, "source">;

export interface ActiveStrategyVersion {
  info: StrategyVersionInfo;
  data: StoredStrategyData;
}

export interface InsertVersionInput {
  data: StrategyDashboardData | StoredStrategyData;
  fileNames: string[];
  note: string;
  kind: "import" | "restore";
  restoredFrom?: number | null;
  createdBy: string;
  /**
   * Optimistic check: the version the import was merged onto (null = the
   * static dataset, no active version). If another admin switched the
   * active version meanwhile, StrategyVersionConflictError is thrown and
   * nothing is written. Omit to skip the check.
   */
  expectedActiveId?: number | null;
}

/** The active version changed between preview/merge and commit. */
export class StrategyVersionConflictError extends Error {
  override name = "StrategyVersionConflictError";
}

export const MAX_LIST_VERSIONS = 50;
const MAX_NOTE = 500;
const MAX_CREATED_BY = 200;
const MAX_FILE_NAMES = 20;
const MAX_FILE_NAME = 255;
// pg_advisory_xact_lock key: serialises "switch the active version" so two
// concurrent imports cannot both try to become active.
const ACTIVE_LOCK_KEY = 72_517_003;

interface VersionRow {
  id: number;
  created_at: string;
  created_by: string;
  file_names: string[] | null;
  note: string;
  kind: string;
  restored_from: number | null;
  active: boolean;
}

const VERSION_COLUMNS =
  "id, created_at, created_by, file_names, note, kind, restored_from, active";

function toInfo(row: VersionRow): StrategyVersionInfo {
  const info: StrategyVersionInfo = {
    id: row.id,
    createdAt: row.created_at,
    createdBy: row.created_by,
    fileNames: row.file_names ?? [],
    note: row.note,
    kind: row.kind === "restore" ? "restore" : "import",
    active: row.active,
  };
  if (row.restored_from !== null) info.restoredFrom = row.restored_from;
  return info;
}

/** Strip control characters, trim, cap length. */
function cleanText(value: string, max: number): string {
  return value
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .trim()
    .slice(0, max);
}

function stripSource(
  data: StrategyDashboardData | StoredStrategyData,
): StoredStrategyData {
  // Drop `source` whatever its value: it is derived from the row on read.
  const { source: _source, ...rest } = data as StrategyDashboardData;
  void _source;
  return rest;
}

const ARRAY_KEYS = [
  "kpi2569",
  "kpi2568",
  "strat69",
  "goals68",
  "partNames",
  "haSections",
  "haItems",
  "summary69",
  "summary68",
] as const;

/**
 * Light shape check of a stored dataset (we wrote it, but a bad row must
 * make the page fall back to the static dataset instead of crashing).
 */
export function isStoredStrategyData(value: unknown): value is StoredStrategyData {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  if (!ARRAY_KEYS.every((k) => Array.isArray(obj[k]))) return false;
  const links = obj.haLinks;
  return !!links && typeof links === "object" && !Array.isArray(links);
}

/** The active version with its dataset, or null when none is active / the row is unusable. */
export async function getActiveVersion(): Promise<ActiveStrategyVersion | null> {
  const rows = await erpQuery<VersionRow & { data: unknown }>(
    `SELECT ${VERSION_COLUMNS}, data FROM strategy_dataset WHERE active LIMIT 1`,
  );
  const row = rows[0];
  if (!row) return null;
  if (!isStoredStrategyData(row.data)) {
    console.error(`[strategy-store] active version ${row.id} has an invalid dataset shape`);
    return null;
  }
  return { info: toInfo(row), data: stripSource(row.data) };
}

/** Newest first, at most `limit` (<= 50) versions, without the datasets. */
export async function listVersions(limit = MAX_LIST_VERSIONS): Promise<StrategyVersionInfo[]> {
  const n = Math.min(Math.max(1, Math.trunc(limit) || MAX_LIST_VERSIONS), MAX_LIST_VERSIONS);
  const rows = await erpQuery<VersionRow>(
    `SELECT ${VERSION_COLUMNS} FROM strategy_dataset
      ORDER BY created_at DESC, id DESC
      LIMIT $1`,
    [n],
  );
  return rows.map(toInfo);
}

async function insertActive(tx: Queryable, input: InsertVersionInput): Promise<StrategyVersionInfo> {
  const fileNames = input.fileNames
    .map((f) => cleanText(f, MAX_FILE_NAME))
    .filter(Boolean)
    .slice(0, MAX_FILE_NAMES);
  const createdBy = cleanText(input.createdBy, MAX_CREATED_BY) || "ไม่ระบุ";
  const note = cleanText(input.note, MAX_NOTE);
  const restoredFrom = input.kind === "restore" ? (input.restoredFrom ?? null) : null;

  await tx.query("SELECT pg_advisory_xact_lock($1)", [ACTIVE_LOCK_KEY]);
  if (input.expectedActiveId !== undefined) {
    const current = await tx.query<{ id: number }>(
      "SELECT id FROM strategy_dataset WHERE active",
    );
    if ((current[0]?.id ?? null) !== input.expectedActiveId) {
      throw new StrategyVersionConflictError("active strategy version changed");
    }
  }
  await tx.query("UPDATE strategy_dataset SET active = false WHERE active");
  const rows = await tx.query<VersionRow>(
    `INSERT INTO strategy_dataset (data, file_names, note, kind, restored_from, created_by, active)
     VALUES ($1::jsonb, $2::text[], $3, $4, $5, $6, true)
     RETURNING ${VERSION_COLUMNS}`,
    [
      JSON.stringify(stripSource(input.data)),
      fileNames,
      note,
      input.kind,
      restoredFrom,
      createdBy,
    ],
  );
  const row = rows[0];
  if (!row) throw new Error("strategy_dataset insert returned no row");
  return toInfo(row);
}

/**
 * Insert a version and make it the only active one, in ONE transaction
 * (a failure leaves the previous active version untouched).
 */
export async function insertVersion(input: InsertVersionInput): Promise<StrategyVersionInfo> {
  return withErpTransaction((tx) => insertActive(tx, input));
}

/**
 * Restore = insert a COPY of version `id` (kind "restore", restored_from
 * = id) and make it active. Returns null when `id` does not exist.
 */
export async function restoreVersion(
  id: number,
  createdBy: string,
): Promise<StrategyVersionInfo | null> {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return withErpTransaction(async (tx) => {
    const rows = await tx.query<{ data: unknown; file_names: string[] | null; note: string }>(
      "SELECT data, file_names, note FROM strategy_dataset WHERE id = $1",
      [id],
    );
    const source = rows[0];
    if (!source) return null;
    if (!isStoredStrategyData(source.data)) {
      throw new Error(`strategy_dataset ${id} has an invalid dataset shape`);
    }
    return insertActive(tx, {
      data: source.data,
      fileNames: source.file_names ?? [],
      note: `กู้คืนจากเวอร์ชัน #${id}: ${source.note}`,
      kind: "restore",
      restoredFrom: id,
      createdBy,
    });
  });
}
