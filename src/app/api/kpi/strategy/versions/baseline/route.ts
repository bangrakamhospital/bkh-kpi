import { adminError, adminMutationGate } from "@/lib/auth/admin-gate";
import { auditStrategyDataset } from "@/lib/auth/audit";
import { authJson, requestMeta } from "@/lib/auth/request";
import {
  invalidateStrategyCache,
  STRATEGY_MESSAGES,
  strategyNotConfigured,
  strategyStoreFailure,
} from "@/lib/kpi/strategy-api";
import type { StrategyVersionInfo } from "@/lib/kpi/strategy-import-types";
import { restoreBaseline } from "@/lib/kpi/strategy-store";

/**
 * POST /api/kpi/strategy/versions/baseline   (admin only, same-origin)
 *   body: empty, or JSON {}
 * -> 200 { version: StrategyVersionInfo }  the NEW active version (kind
 *    "baseline") = the verified static dataset shipped with the code
 *    (history is never rewritten; older versions stay restorable)
 *    400 bad body, 401/403/429 gate, 503 database.
 * Expires the /strategy cache tag and writes an audit record.
 */

const ROUTE = "api/kpi/strategy/versions/baseline";
const MAX_BODY = 64;

/** True for an empty body or a JSON `{}` body. */
async function isEmptyBody(request: Request): Promise<boolean> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (!Number.isFinite(declared) || declared > MAX_BODY) return false;
  let text: string;
  try {
    text = await request.text();
  } catch {
    return false;
  }
  if (Buffer.byteLength(text, "utf8") > MAX_BODY) return false;
  if (text.trim() === "") return true;
  const type = (request.headers.get("content-type") ?? "").trim();
  if (!/^application\/json(\s*;|$)/i.test(type)) return false;
  try {
    const body: unknown = JSON.parse(text);
    return (
      typeof body === "object" &&
      body !== null &&
      !Array.isArray(body) &&
      Object.keys(body).length === 0
    );
  } catch {
    return false;
  }
}

export async function POST(request: Request): Promise<Response> {
  const gate = await adminMutationGate(request, ROUTE);
  if (!gate.ok) return gate.response;
  const notConfigured = strategyNotConfigured();
  if (notConfigured) return notConfigured;

  if (!(await isEmptyBody(request))) return adminError(400, STRATEGY_MESSAGES.badBody);

  let version: StrategyVersionInfo;
  try {
    version = await restoreBaseline(gate.admin.name || gate.admin.username);
  } catch (err) {
    return strategyStoreFailure(ROUTE, err);
  }

  invalidateStrategyCache();
  auditStrategyDataset({
    action: "strategy_baseline",
    actor: gate.admin.username,
    actorName: gate.admin.name,
    versionId: version.id,
    fileNames: [],
    meta: requestMeta(request.headers),
  });
  return authJson({ version });
}
