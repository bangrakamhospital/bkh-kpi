import { auditStrategyExport } from "@/lib/auth/audit";
import { requireSession } from "@/lib/auth/guard";
import { authJson, requestMeta } from "@/lib/auth/request";
import { errorCode, getStrategyBase } from "@/lib/kpi/strategy";
import {
  bangkokDateBE,
  downloadHeaders,
  STRATEGY_MESSAGES,
  strategyStoreFailure,
  XLSX_CONTENT_TYPE,
} from "@/lib/kpi/strategy-api";
import { buildStrategyWorkbook } from "@/lib/kpi/strategy-export";
import type { StrategyDashboardData } from "@/lib/kpi/strategy-types";

/**
 * GET /api/kpi/strategy/export   (logged-in, approved users)
 * -> 200 .xlsx of the dataset shown on /strategy (the active version, or
 *    the static dataset when none / ERP not configured) in the hospital's
 *    sheet layout — the file can be edited and imported back. Name
 *    "ตัวชี้วัดยุทธศาสตร์และHA-{BE date}.xlsx". Aggregates + KPI owners
 *    as shown on the page, no patient data.
 *    401/503 session gate, 503 database down (never silently the static
 *    dataset), 500 workbook failure. `private, no-store`, audited.
 */

const ROUTE = "api/kpi/strategy/export";

export async function GET(request: Request): Promise<Response> {
  const session = await requireSession(ROUTE);
  if (!session.ok) return session.response;

  let data: StrategyDashboardData;
  try {
    data = await getStrategyBase();
  } catch (err) {
    return strategyStoreFailure(ROUTE, err);
  }

  let buffer: Buffer;
  try {
    buffer = await buildStrategyWorkbook(data);
  } catch (err) {
    console.error(`[${ROUTE}] workbook failed (${errorCode(err)})`);
    return authJson({ error: STRATEGY_MESSAGES.exportFailed }, 500);
  }

  auditStrategyExport({
    actor: session.user.username,
    actorName: session.user.name,
    versionId: data.source.kind === "import" ? (data.source.versionId ?? null) : null,
    meta: requestMeta(request.headers),
  });
  const date = bangkokDateBE();
  return new Response(new Uint8Array(buffer), {
    headers: downloadHeaders(
      `ตัวชี้วัดยุทธศาสตร์และHA-${date}.xlsx`,
      `strategy-ha-${date}.xlsx`,
      XLSX_CONTENT_TYPE,
      buffer.byteLength,
    ),
  });
}
