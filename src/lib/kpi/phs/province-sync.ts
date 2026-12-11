import "server-only";

import { createHash } from "node:crypto";
import { revalidateTag } from "next/cache";

import { isErpConfigured } from "@/lib/erp/db";
import {
  DISTRICT_LEVEL,
  parseDatabase,
  parseReport,
  ProvinceShapeError,
} from "./province-schema";
import { lastSyncTimes, recordSync, type SyncStatus, type SyncTrigger } from "./province-store";
import type { ProvinceReport, ProvinceSnapshot } from "./types";

/**
 * Pulls the provincial KPI data (kpi.plkhealth.go.th) for one fiscal year:
 *   GET /api/kpi/database?moneyYear={fy}                  (definitions)
 *   GET /api/kpi/report?moneyYear={fy}&kpiId={id}          (per KPI, only
 *       the district-level ones; only the row of อ.บางระกำ is kept)
 * Server-side only, sequential with a short pause (~47 requests), 20 s
 * timeout and 2 MB limit per response, generic User-Agent (no contact
 * data). Any failed request / unexpected shape fails the whole sync and
 * nothing is stored, so the previous snapshot stays in use.
 *
 * Triggers:
 *  - scheduleAutoSync(): from the page, at most once per AUTO_INTERVAL per
 *    fiscal year (after a failure: retried after FAILURE_RETRY)
 *  - POST /api/kpi/phs/sync (admin)
 * One sync per fiscal year at a time in this process.
 */

export const PROVINCE_BASE_URL = "https://kpi.plkhealth.go.th";
const USER_AGENT = "bkh-kpi-sync/1.0";
const TIMEOUT_MS = 20_000;
const MAX_BYTES = 2 * 1024 * 1024;
const PAUSE_MS = 150;
/** Auto sync when the last attempt is older than this. */
const AUTO_INTERVAL_MS = 20 * 60 * 60 * 1000;
/** ... or, when the last attempt failed, older than this. */
const FAILURE_RETRY_MS = 60 * 60 * 1000;

/** Cache tag of the page data read from the snapshot (see dashboard.ts). */
export const PHS_PROVINCE_CACHE_TAG = "kpi:phs-province";

export class ProvinceFetchError extends Error {
  override name = "ProvinceFetchError";
  constructor(readonly code: string) {
    super(`province fetch failed (${code})`);
  }
}

export interface SyncResult {
  status: SyncStatus;
  kpiCount: number;
  reportCount: number;
  errorCode?: string;
}

const inflight = new Map<number, Promise<SyncResult>>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(path: string, params: Record<string, string>): Promise<unknown> {
  const url = new URL(path, PROVINCE_BASE_URL);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
      redirect: "error",
    });
  } catch (err) {
    throw new ProvinceFetchError(
      err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network",
    );
  }
  if (!res.ok) throw new ProvinceFetchError(`http_${res.status}`);
  if (!/json/i.test(res.headers.get("content-type") ?? "")) {
    throw new ProvinceFetchError("not_json");
  }
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > MAX_BYTES) throw new ProvinceFetchError("too_large");
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new ProvinceFetchError("too_large");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ProvinceFetchError("bad_json");
  }
}

/** Fetches + validates everything; throws on the first problem. */
export async function fetchProvinceSnapshot(fiscalYear: number): Promise<ProvinceSnapshot> {
  const fy = String(fiscalYear);
  const allKpis = parseDatabase(await fetchJson("/api/kpi/database", { moneyYear: fy }), fiscalYear);
  const kpis = allKpis.filter((k) => k.areaLevel === DISTRICT_LEVEL);
  if (kpis.length === 0) throw new ProvinceShapeError("database: no district-level KPI");
  const reports: Record<string, ProvinceReport> = {};
  for (const k of kpis) {
    await sleep(PAUSE_MS);
    const report = parseReport(
      await fetchJson("/api/kpi/report", { moneyYear: fy, kpiId: k.id }),
    );
    if (report) reports[k.id] = report;
  }
  return { fiscalYear, kpis, reports };
}

/** Canonical JSON (sorted keys) for the change-detection hash. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function errorCodeOf(err: unknown): string {
  if (err instanceof ProvinceFetchError) return err.code;
  if (err instanceof ProvinceShapeError) return "shape";
  return err instanceof Error ? err.name : "error";
}

async function runSync(fiscalYear: number, trigger: SyncTrigger): Promise<SyncResult> {
  const startedAt = new Date();
  let snapshot: ProvinceSnapshot | null = null;
  let errorCode: string | undefined;
  try {
    snapshot = await fetchProvinceSnapshot(fiscalYear);
  } catch (err) {
    errorCode = errorCodeOf(err);
    console.error(`[kpi/phs] province sync ${fiscalYear} failed (${errorCode})`);
  }
  const sha256 = snapshot
    ? createHash("sha256").update(canonical({ kpis: snapshot.kpis, reports: snapshot.reports })).digest("hex")
    : "";
  const { status } = await recordSync({
    fiscalYear,
    trigger,
    startedAt,
    snapshot: snapshot ? { data: snapshot, sha256 } : null,
    errorCode,
  });
  return {
    status,
    kpiCount: snapshot?.kpis.length ?? 0,
    reportCount: snapshot ? Object.keys(snapshot.reports).length : 0,
    ...(errorCode ? { errorCode } : {}),
  };
}

/**
 * Runs one sync (joins a running one of the same year). Records the
 * attempt; throws only when the ERP database itself fails.
 */
export function syncProvince(fiscalYear: number, trigger: SyncTrigger): Promise<SyncResult> {
  const running = inflight.get(fiscalYear);
  if (running) return running;
  const p = runSync(fiscalYear, trigger).finally(() => inflight.delete(fiscalYear));
  inflight.set(fiscalYear, p);
  return p;
}

/** Expires the cached page data that reads the snapshot. */
export function invalidateProvinceCache(): void {
  revalidateTag(PHS_PROVINCE_CACHE_TAG, { expire: 0 });
}

/** true when PHS_KPI_AUTO_SYNC is not "0" / "off" / "false". */
function autoSyncEnabled(): boolean {
  const v = process.env.PHS_KPI_AUTO_SYNC?.trim().toLowerCase();
  return !(v === "0" || v === "off" || v === "false");
}

/**
 * Daily refresh: when the last attempt of this fiscal year is old enough,
 * sync now. Meant to be called inside `after()` (never blocks a page).
 * Never throws.
 */
export async function autoSyncIfStale(fiscalYear: number, now = Date.now()): Promise<void> {
  if (!autoSyncEnabled() || !isErpConfigured() || inflight.has(fiscalYear)) return;
  try {
    const t = await lastSyncTimes(fiscalYear);
    const lastAttempt = t.lastAttemptAt ? Date.parse(t.lastAttemptAt) : 0;
    const lastFailed =
      t.lastFailureAt !== null && (t.lastSuccessAt === null || t.lastFailureAt > t.lastSuccessAt);
    const wait = lastFailed ? FAILURE_RETRY_MS : AUTO_INTERVAL_MS;
    if (now - lastAttempt < wait) return;
    await syncProvince(fiscalYear, "auto");
  } catch (err) {
    const code = (err as { code?: unknown })?.code;
    console.error(
      `[kpi/phs] auto sync ${fiscalYear} not run (${typeof code === "string" ? code : err instanceof Error ? err.name : "error"})`,
    );
  }
}
