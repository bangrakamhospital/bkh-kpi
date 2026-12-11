import "server-only";

import { erpQuery, isErpConfigured, withErpTransaction } from "@/lib/erp/db";
import { isProvinceKpiMeta, isProvinceReport } from "./province-schema";
import type { ProvinceData, ProvinceReport, ProvinceSnapshot } from "./types";

/**
 * Provincial KPI snapshots in PostgreSQL (erp.phs_kpi_snapshot +
 * erp.phs_kpi_sync_log, migration 005). Append-only. Snapshot data is
 * re-validated on read; a stored row that does not validate is ignored
 * (treated as "no snapshot") rather than shown.
 * Errors: ErpConfigError / ErpDbError (SQLSTATE only), never logged with
 * values.
 */

export type SyncTrigger = "auto" | "admin";
export type SyncStatus = "stored" | "unchanged" | "failed";

interface SnapshotRow {
  id: number;
  data: unknown;
  sha256: string;
  created_at: string;
}

function toSnapshot(fiscalYear: number, data: unknown): ProvinceSnapshot | null {
  if (typeof data !== "object" || data === null) return null;
  const d = data as { kpis?: unknown; reports?: unknown };
  if (!Array.isArray(d.kpis) || d.kpis.length === 0 || !d.kpis.every(isProvinceKpiMeta)) return null;
  if (typeof d.reports !== "object" || d.reports === null || Array.isArray(d.reports)) return null;
  const reports: Record<string, ProvinceReport> = {};
  for (const [id, r] of Object.entries(d.reports as Record<string, unknown>)) {
    if (!isProvinceReport(r)) return null;
    reports[id] = r;
  }
  return { fiscalYear, kpis: d.kpis, reports };
}

/** Last attempt (any status) and last success of a fiscal year. */
export async function lastSyncTimes(fiscalYear: number): Promise<{
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
}> {
  const rows = await erpQuery<{
    last_attempt: string | null;
    last_success: string | null;
    last_failure: string | null;
  }>(
    `SELECT MAX(started_at) AS last_attempt,
            MAX(finished_at) FILTER (WHERE status <> 'failed') AS last_success,
            MAX(finished_at) FILTER (WHERE status = 'failed') AS last_failure
     FROM phs_kpi_sync_log WHERE fiscal_year = $1`,
    [fiscalYear],
  );
  const r = rows[0];
  return {
    lastAttemptAt: r?.last_attempt ?? null,
    lastSuccessAt: r?.last_success ?? null,
    lastFailureAt: r?.last_failure ?? null,
  };
}

/** Writes a new snapshot (when changed) and the log row in one transaction. */
export async function recordSync(entry: {
  fiscalYear: number;
  trigger: SyncTrigger;
  startedAt: Date;
  /** null = failed attempt. */
  snapshot: { data: ProvinceSnapshot; sha256: string } | null;
  errorCode?: string;
}): Promise<{ status: SyncStatus; snapshotId: number | null }> {
  return withErpTransaction(async (tx) => {
    let status: SyncStatus = "failed";
    let snapshotId: number | null = null;
    if (entry.snapshot) {
      const latest = await tx.query<{ id: number; sha256: string }>(
        `SELECT id, sha256 FROM phs_kpi_snapshot
         WHERE fiscal_year = $1 ORDER BY id DESC LIMIT 1`,
        [entry.fiscalYear],
      );
      if (latest[0]?.sha256 === entry.snapshot.sha256) {
        status = "unchanged";
        snapshotId = latest[0].id;
      } else {
        const { kpis, reports } = entry.snapshot.data;
        const inserted = await tx.query<{ id: number }>(
          `INSERT INTO phs_kpi_snapshot (fiscal_year, data, sha256, kpi_count, report_count)
           VALUES ($1, $2::jsonb, $3, $4, $5) RETURNING id`,
          [
            entry.fiscalYear,
            JSON.stringify({ kpis, reports }),
            entry.snapshot.sha256,
            kpis.length,
            Object.keys(reports).length,
          ],
        );
        status = "stored";
        snapshotId = inserted[0].id;
      }
    }
    await tx.query(
      `INSERT INTO phs_kpi_sync_log
         (fiscal_year, triggered_by, status, snapshot_id, error_code, started_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        entry.fiscalYear,
        entry.trigger,
        status,
        snapshotId,
        entry.snapshot ? null : (entry.errorCode ?? "error").slice(0, 100),
        entry.startedAt.toISOString(),
      ],
    );
    return { status, snapshotId };
  });
}

/**
 * The latest valid snapshot + sync times. Never throws: when the ERP
 * database is not configured or down, returns available = false.
 */
export async function readProvinceData(fiscalYear: number): Promise<ProvinceData> {
  const empty: ProvinceData = {
    snapshot: null,
    storedAt: null,
    lastSyncAt: null,
    lastFailureAt: null,
    available: false,
  };
  if (!isErpConfigured()) return empty;
  try {
    // Sequential on purpose: two tiny queries on one pooled connection.
    const rows = await erpQuery<SnapshotRow>(
      `SELECT id, data, sha256, created_at FROM phs_kpi_snapshot
       WHERE fiscal_year = $1 ORDER BY id DESC LIMIT 1`,
      [fiscalYear],
    );
    const times = await lastSyncTimes(fiscalYear);
    const row = rows[0];
    const snapshot = row ? toSnapshot(fiscalYear, row.data) : null;
    if (row && !snapshot) {
      console.error(`[kpi/phs] snapshot ${row.id} failed validation, ignored`);
    }
    const lastFailureAt =
      times.lastFailureAt && (!times.lastSuccessAt || times.lastFailureAt > times.lastSuccessAt)
        ? times.lastFailureAt
        : null;
    return {
      snapshot,
      storedAt: snapshot ? row.created_at : null,
      lastSyncAt: times.lastSuccessAt,
      lastFailureAt,
      available: true,
    };
  } catch (err) {
    const code = (err as { code?: unknown })?.code;
    console.error(
      `[kpi/phs] province snapshot read failed (${typeof code === "string" ? code : err instanceof Error ? err.name : "error"})`,
    );
    return empty;
  }
}
