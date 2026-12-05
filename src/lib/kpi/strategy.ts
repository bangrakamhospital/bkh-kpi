import "server-only";

import { cacheLife, cacheTag, io } from "next/cache";

import { ErpConfigError, ErpDbError, isErpConfigured } from "@/lib/erp/db";
import { loadStaticStrategy } from "@/lib/kpi/sources/strategy-static";
import { getActiveVersion } from "@/lib/kpi/strategy-store";
import type { StrategyDashboardData } from "@/lib/kpi/strategy-types";

/**
 * "ยุทธศาสตร์ & HA" (/strategy) — strategic KPIs and HA Part I–IV
 * indicators, one block / column per fiscal year (years come from the
 * data). Aggregates only.
 *
 * Source: the active version imported by an admin (PostgreSQL
 * erp.strategy_dataset, see ./strategy-store.ts and
 * /api/kpi/strategy/import) when the ERP database is configured and a
 * version exists; otherwise the verified static dataset
 * (sources/strategy-static.*). `source` tells the UI which one it got.
 *
 * Rendering contract (Cache Components), same as ppfs.ts: `await io()`
 * first so the database is never queried at build / prerender time;
 * render the caller inside <Suspense>. Cached "days" under
 * STRATEGY_CACHE_TAG; an import / restore expires the tag immediately
 * (revalidateTag(STRATEGY_CACHE_TAG, { expire: 0 }) in the route
 * handlers). A database error never breaks the page: the static dataset
 * is shown and cached for "minutes" only, so the imported one comes back
 * by itself once the database is reachable again.
 */
export const STRATEGY_CACHE_TAG = "kpi-strategy";

export async function getStrategyDashboard(): Promise<StrategyDashboardData> {
  await io();
  return loadStrategyDashboard();
}

async function loadStrategyDashboard(): Promise<StrategyDashboardData> {
  "use cache";
  cacheTag(STRATEGY_CACHE_TAG);

  const result = await loadFromStore();
  // Exactly one cacheLife call per invocation (see cacheLife docs).
  if (result.failed) {
    cacheLife("minutes");
  } else {
    cacheLife("days");
  }
  return result.data ?? loadStaticStrategy();
}

/** Imported dataset or null (none / not configured); `failed` = database error. */
async function loadFromStore(): Promise<{ data: StrategyDashboardData | null; failed: boolean }> {
  if (!isErpConfigured()) return { data: null, failed: false };
  try {
    const active = await getActiveVersion();
    if (!active) return { data: null, failed: false };
    return {
      data: {
        ...active.data,
        source: {
          kind: "import",
          versionId: active.info.id,
          createdAt: active.info.createdAt,
          createdBy: active.info.createdBy,
        },
      },
      failed: false,
    };
  } catch (err) {
    console.error(`[strategy] cannot read imported dataset (${errorCode(err)}), showing static data`);
    return { data: null, failed: true };
  }
}

/**
 * Current dataset, UNCACHED, as the base an import is merged onto
 * (preview / commit in /api/kpi/strategy/import). Unlike the page it does
 * NOT hide database errors (ErpDbError is thrown): merging onto the
 * static dataset while the active version is unreadable would silently
 * drop earlier imports. Not configured -> static dataset.
 */
export async function getStrategyBase(): Promise<StrategyDashboardData> {
  if (!isErpConfigured()) return loadStaticStrategy();
  const active = await getActiveVersion();
  if (!active) return loadStaticStrategy();
  return {
    ...active.data,
    source: {
      kind: "import",
      versionId: active.info.id,
      createdAt: active.info.createdAt,
      createdBy: active.info.createdBy,
    },
  };
}

/** Error code safe to log (SQLSTATE / class name only, never a message). */
export function errorCode(err: unknown): string {
  if (err instanceof ErpDbError) return err.code ?? "db";
  if (err instanceof ErpConfigError) return "not_configured";
  if (err instanceof Error) return err.name;
  return "unknown";
}
