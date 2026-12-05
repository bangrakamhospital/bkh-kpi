import "server-only";

import { createHash } from "node:crypto";

import type { QueryResultRow } from "pg";

import { erpQuery, withErpTransaction, type Queryable } from "@/lib/erp/db";
import { loadStaticStrategy } from "@/lib/kpi/sources/strategy-static";
import type {
  StrategyStoredFile,
  StrategyVersionInfo,
} from "@/lib/kpi/strategy-import-types";
import { normalizeStrategyData } from "@/lib/kpi/strategy-normalize";
import type { StrategyDashboardData } from "@/lib/kpi/strategy-types";

/**
 * Versions of the strategy & HA dataset (/strategy) in PostgreSQL
 * (table erp.strategy_dataset, migrations 003 + 004). Every import /
 * restore / baseline is a new row; exactly one row (or none) is active and
 * shown on the page. History is never rewritten: only `active` is ever
 * updated, rows are never deleted (enforced by grants + trigger).
 *
 * `data` is StrategyDashboardData WITHOUT `source` (the page fills
 * `source` from the row). Aggregates only. Rows are always read through
 * normalizeStrategyData(): rows written before fiscal years came from the
 * data (PR #40 shape) are converted on read.
 *
 * Original uploaded files (erp.strategy_file, migration 004) are stored
 * with their import version, in the same transaction. A restore does not
 * copy them: its `files` are those of the import it (transitively)
 * restored. Lists never read file contents; getStoredFile() does (admin
 * download only — files may contain staff names). File contents are never
 * logged.
 *
 * Errors: ErpConfigError (not configured) / ErpDbError (SQLSTATE only).
 */

/** The stored dataset (no `source`). */
export type StoredStrategyData = Omit<StrategyDashboardData, "source">;

export interface ActiveStrategyVersion {
  info: StrategyVersionInfo;
  data: StoredStrategyData;
}

/** One uploaded file to keep with an import version (the exact bytes that were parsed). */
export interface StrategyFileInput {
  name: string;
  bytes: Uint8Array;
}

export interface InsertVersionInput {
  data: StrategyDashboardData | StoredStrategyData;
  fileNames: string[];
  /** Original files (kind "import" only; ignored otherwise). */
  files?: StrategyFileInput[];
  note: string;
  kind: StrategyVersionInfo["kind"];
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

/** A stored original file with its bytes (download). */
export interface StoredStrategyFile extends StrategyStoredFile {
  datasetId: number;
  content: Buffer;
}

/** The active version changed between preview/merge and commit. */
export class StrategyVersionConflictError extends Error {
  override name = "StrategyVersionConflictError";
}

export const MAX_LIST_VERSIONS = 50;
/** Same limit as the importer (MAX_FILE_BYTES) and the 004 CHECK. */
export const MAX_STORED_FILE_BYTES = 5 * 1024 * 1024;
export const BASELINE_NOTE = "คืนค่าข้อมูลตั้งต้น (ไฟล์ต้นฉบับที่ตรวจสอบแล้ว)";
const MAX_STORED_FILES = 20;
const MAX_NOTE = 500;
const MAX_CREATED_BY = 200;
const MAX_FILE_NAMES = 20;
const MAX_FILE_NAME = 255;
// A restore chain longer than this is not followed (never happens: each
// restore points at an older row).
const MAX_RESTORE_DEPTH = 100;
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

interface FileRow {
  version_id: number;
  id: number;
  file_name: string;
  size: number;
}

const VERSION_COLUMNS =
  "id, created_at, created_by, file_names, note, kind, restored_from, active";

function kindOf(kind: string): StrategyVersionInfo["kind"] {
  return kind === "restore" || kind === "baseline" ? kind : "import";
}

function toInfo(row: VersionRow, files: StrategyStoredFile[] = []): StrategyVersionInfo {
  const info: StrategyVersionInfo = {
    id: row.id,
    createdAt: row.created_at,
    createdBy: row.created_by,
    fileNames: row.file_names ?? [],
    note: row.note,
    kind: kindOf(row.kind),
    active: row.active,
    files,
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

/**
 * Files per version id (id, name, size — never the contents): the files
 * of the version itself (import) or of the import it restored, following
 * restored_from through restores of restores. Baselines have none.
 */
async function filesOfVersions(
  db: Queryable,
  ids: number[],
): Promise<Map<number, StrategyStoredFile[]>> {
  const out = new Map<number, StrategyStoredFile[]>();
  if (ids.length === 0) return out;
  const rows = await db.query<FileRow>(
    `WITH RECURSIVE chain AS (
       SELECT d.id AS version_id, d.id AS dataset_id, d.kind, d.restored_from, 0 AS depth
         FROM strategy_dataset d
        WHERE d.id = ANY($1::bigint[])
       UNION ALL
       SELECT c.version_id, d.id, d.kind, d.restored_from, c.depth + 1
         FROM chain c
         JOIN strategy_dataset d ON d.id = c.restored_from
        WHERE c.kind = 'restore' AND c.depth < $2
     )
     SELECT c.version_id, f.id, f.file_name, f.size
       FROM chain c
       JOIN strategy_file f ON f.dataset_id = c.dataset_id
      WHERE c.kind = 'import'
      ORDER BY c.version_id, f.id`,
    [ids, MAX_RESTORE_DEPTH],
  );
  for (const r of rows) {
    const list = out.get(r.version_id) ?? [];
    list.push({ id: r.id, name: r.file_name, size: r.size });
    out.set(r.version_id, list);
  }
  return out;
}

async function withFiles(db: Queryable, rows: VersionRow[]): Promise<StrategyVersionInfo[]> {
  const files = await filesOfVersions(
    db,
    rows.map((r) => r.id),
  );
  return rows.map((r) => toInfo(r, files.get(r.id) ?? []));
}

const pool: Queryable = {
  query: <R extends QueryResultRow>(sql: string, params?: Parameters<typeof erpQuery>[1]) =>
    erpQuery<R>(sql, params),
};

/** The active version with its dataset, or null when none is active / the row is unusable. */
export async function getActiveVersion(): Promise<ActiveStrategyVersion | null> {
  const rows = await erpQuery<VersionRow & { data: unknown }>(
    `SELECT ${VERSION_COLUMNS}, data FROM strategy_dataset WHERE active LIMIT 1`,
  );
  const row = rows[0];
  if (!row) return null;
  const data = normalizeStrategyData(row.data);
  if (!data) {
    console.error(`[strategy-store] active version ${row.id} has an invalid dataset shape`);
    return null;
  }
  const [info] = await withFiles(pool, [row]);
  return { info, data };
}

/** Newest first, at most `limit` (<= 50) versions, without the datasets / file contents. */
export async function listVersions(limit = MAX_LIST_VERSIONS): Promise<StrategyVersionInfo[]> {
  const n = Math.min(Math.max(1, Math.trunc(limit) || MAX_LIST_VERSIONS), MAX_LIST_VERSIONS);
  const rows = await erpQuery<VersionRow>(
    `SELECT ${VERSION_COLUMNS} FROM strategy_dataset
      ORDER BY created_at DESC, id DESC
      LIMIT $1`,
    [n],
  );
  return withFiles(pool, rows);
}

/** Validated files to store: non-empty, <= 5 MB each, at most MAX_STORED_FILES. */
function cleanFiles(files: StrategyFileInput[] | undefined): StrategyFileInput[] {
  if (!files) return [];
  if (files.length > MAX_STORED_FILES) throw new RangeError("too many strategy files");
  return files.map((f) => {
    const size = f.bytes.byteLength;
    if (size === 0 || size > MAX_STORED_FILE_BYTES) throw new RangeError("strategy file size out of range");
    return { name: cleanText(f.name, MAX_FILE_NAME) || "ไม่ระบุชื่อ", bytes: f.bytes };
  });
}

async function insertFiles(
  tx: Queryable,
  datasetId: number,
  files: StrategyFileInput[],
): Promise<StrategyStoredFile[]> {
  const stored: StrategyStoredFile[] = [];
  for (const f of files) {
    const buf = Buffer.from(f.bytes.buffer, f.bytes.byteOffset, f.bytes.byteLength);
    // bytea via base64 text: SqlParam carries no binary values.
    const rows = await tx.query<{ id: number; file_name: string; size: number }>(
      `INSERT INTO strategy_file (dataset_id, file_name, size, sha256, content)
       VALUES ($1, $2, $3, $4, decode($5, 'base64'))
       RETURNING id, file_name, size`,
      [
        datasetId,
        f.name,
        buf.byteLength,
        createHash("sha256").update(buf).digest("hex"),
        buf.toString("base64"),
      ],
    );
    const row = rows[0];
    if (!row) throw new Error("strategy_file insert returned no row");
    stored.push({ id: row.id, name: row.file_name, size: row.size });
  }
  return stored;
}

async function insertActive(tx: Queryable, input: InsertVersionInput): Promise<StrategyVersionInfo> {
  const fileNames = input.fileNames
    .map((f) => cleanText(f, MAX_FILE_NAME))
    .filter(Boolean)
    .slice(0, MAX_FILE_NAMES);
  const createdBy = cleanText(input.createdBy, MAX_CREATED_BY) || "ไม่ระบุ";
  const note = cleanText(input.note, MAX_NOTE);
  const restoredFrom = input.kind === "restore" ? (input.restoredFrom ?? null) : null;
  const files = input.kind === "import" ? cleanFiles(input.files) : [];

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
  if (input.kind === "import") return toInfo(row, await insertFiles(tx, row.id, files));
  const [info] = await withFiles(tx, [row]);
  return info;
}

/**
 * Insert a version, its original files (kind "import") and make it the
 * only active one, in ONE transaction (a failure leaves the previous
 * active version untouched and stores no file).
 */
export async function insertVersion(input: InsertVersionInput): Promise<StrategyVersionInfo> {
  return withErpTransaction((tx) => insertActive(tx, input));
}

/**
 * Restore = insert a COPY of version `id` (kind "restore", restored_from
 * = id) and make it active. Files are not copied (`files` = those of the
 * import behind `id`). Returns null when `id` does not exist.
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
    // An old-shape row is restored as a copy in the current shape.
    const data = normalizeStrategyData(source.data);
    if (!data) {
      throw new Error(`strategy_dataset ${id} has an invalid dataset shape`);
    }
    return insertActive(tx, {
      data,
      fileNames: source.file_names ?? [],
      note: `กู้คืนจากเวอร์ชัน #${id}: ${source.note}`,
      kind: "restore",
      restoredFrom: id,
      createdBy,
    });
  });
}

/**
 * Back to the verified static dataset: insert a NEW version (kind
 * "baseline", no files) with loadStaticStrategy() and make it active.
 */
export async function restoreBaseline(createdBy: string): Promise<StrategyVersionInfo> {
  return insertVersion({
    data: loadStaticStrategy(),
    fileNames: [],
    note: BASELINE_NOTE,
    kind: "baseline",
    createdBy,
  });
}

/** One stored original file WITH its bytes, or null when `id` does not exist. */
export async function getStoredFile(id: number): Promise<StoredStrategyFile | null> {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const rows = await erpQuery<{
    id: number;
    dataset_id: number;
    file_name: string;
    size: number;
    content: Uint8Array;
  }>(
    "SELECT id, dataset_id, file_name, size, content FROM strategy_file WHERE id = $1",
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  const content = Buffer.isBuffer(row.content)
    ? row.content
    : Buffer.from(row.content.buffer, row.content.byteOffset, row.content.byteLength);
  return { id: row.id, datasetId: row.dataset_id, name: row.file_name, size: row.size, content };
}
