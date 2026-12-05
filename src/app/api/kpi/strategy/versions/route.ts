import { adminGate } from "@/lib/auth/admin-gate";
import { authJson } from "@/lib/auth/request";
import {
  sourceFromVersions,
  strategyNotConfigured,
  strategyStoreFailure,
} from "@/lib/kpi/strategy-api";
import type { StrategyVersionInfo } from "@/lib/kpi/strategy-import-types";
import { listVersions } from "@/lib/kpi/strategy-store";

/**
 * GET /api/kpi/strategy/versions   (admin only)
 * -> 200 { versions: StrategyVersionInfo[] (newest first, <= 50, no datasets;
 *          `files` = id / name / size of the original files, no contents),
 *          source: StrategySourceInfo (what /strategy shows) }
 *    401/403/429 gate, 503 ERP database not configured / down.
 * `private, no-store`; per request (the gate calls connection()).
 */

const ROUTE = "api/kpi/strategy/versions";

export async function GET(): Promise<Response> {
  const gate = await adminGate(ROUTE);
  if (!gate.ok) return gate.response;
  const notConfigured = strategyNotConfigured();
  if (notConfigured) return notConfigured;

  let versions: StrategyVersionInfo[];
  try {
    versions = await listVersions();
  } catch (err) {
    return strategyStoreFailure(ROUTE, err);
  }
  return authJson({ versions, source: sourceFromVersions(versions) });
}
