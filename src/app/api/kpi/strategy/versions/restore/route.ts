import { adminError, adminMutationGate, readJsonBody } from "@/lib/auth/admin-gate";
import { auditStrategyDataset } from "@/lib/auth/audit";
import { authJson, requestMeta } from "@/lib/auth/request";
import {
  invalidateStrategyCache,
  STRATEGY_MESSAGES,
  strategyNotConfigured,
  strategyStoreFailure,
} from "@/lib/kpi/strategy-api";
import type { StrategyVersionInfo } from "@/lib/kpi/strategy-import-types";
import { restoreVersion } from "@/lib/kpi/strategy-store";

/**
 * POST /api/kpi/strategy/versions/restore   (admin only, same-origin JSON)
 *   body { id: number }  version to restore
 * -> 200 { version: StrategyVersionInfo }  the NEW active version, a copy
 *    of `id` (kind "restore", restoredFrom = id; history is never rewritten)
 *    400 bad body, 404 unknown id, 401/403/429 gate, 503 database.
 * Expires the /strategy cache tag and writes an audit record.
 */

const ROUTE = "api/kpi/strategy/versions/restore";

function parseId(body: unknown): number | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== "id") return null;
  const id = (body as { id: unknown }).id;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function POST(request: Request): Promise<Response> {
  const gate = await adminMutationGate(request, ROUTE);
  if (!gate.ok) return gate.response;
  const notConfigured = strategyNotConfigured();
  if (notConfigured) return notConfigured;

  const id = parseId(await readJsonBody(request, 256));
  if (id === null) return adminError(400, STRATEGY_MESSAGES.badBody);

  let version: StrategyVersionInfo | null;
  try {
    version = await restoreVersion(id, gate.admin.name || gate.admin.username);
  } catch (err) {
    return strategyStoreFailure(ROUTE, err);
  }
  if (!version) return adminError(404, STRATEGY_MESSAGES.versionNotFound);

  invalidateStrategyCache();
  auditStrategyDataset({
    action: "strategy_restore",
    actor: gate.admin.username,
    actorName: gate.admin.name,
    versionId: version.id,
    restoredFrom: id,
    fileNames: version.fileNames,
    meta: requestMeta(request.headers),
  });
  return authJson({ version });
}
