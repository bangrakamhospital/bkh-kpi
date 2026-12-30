import type { NextRequest } from "next/server";
import { connection } from "next/server";

import { adminRateLimit } from "@/lib/auth/admin-gate";
import { auditDataAccess } from "@/lib/auth/audit";
import { requireSession } from "@/lib/auth/guard";
import { authJson, clientIp, requestMeta } from "@/lib/auth/request";
import { listEnvRecordsWithNames } from "@/lib/dept/env";
import { ENV_MIN_FISCAL_YEAR } from "@/lib/dept/env-types";
import { listWasteDisposals } from "@/lib/dept/env-waste";
import { getEnvWasteData } from "@/lib/dept/env-waste-dashboard";
import { buildEnvWasteWorkbook, envWasteExcelFileName } from "@/lib/dept/env-waste-excel";
import { resolveDeptPeriod } from "@/lib/dept/period";
import { isErpConfigured } from "@/lib/erp/db";
import { jsonError, routeErrorResponse } from "@/lib/kpi/screening-api";

const ROUTE = "api/dept/env/export/waste";
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * GET /api/dept/env/export/waste?fy=2570&m=2026-12 (or m=all)
 * -> .xlsx of the waste section of /dept/env for the period. Same content
 *    as the page for the same user:
 *  - anyone: values per day + aggregates (no staff names, no slip numbers,
 *    contractor or baht, external sites as a daily total only)
 *  - approved login: + staff names, slip numbers, contractor, baht, cost
 *    per kg, kg per external site (export audit-logged)
 * Always `private, no-store`. Rate limit per user or IP (429).
 * Errors: JSON { error } 400 / 429 / 503 / 500.
 */
export async function GET(request: NextRequest): Promise<Response> {
  await connection();
  const q = request.nextUrl.searchParams;
  const resolved = resolveDeptPeriod(q.get("fy") ?? undefined, q.get("m") ?? undefined, ENV_MIN_FISCAL_YEAR);
  if (!resolved.ok) return jsonError(400, resolved.error);
  const period = resolved.period;

  const session = await requireSession(ROUTE);
  const user = session.ok ? session.user : null;

  const retryAfter = adminRateLimit(`dept-env-export|${user ? user.username : clientIp(request.headers)}`);
  if (retryAfter > 0) {
    return authJson({ error: "เรียกใช้งานถี่เกินไป กรุณาลองใหม่ภายหลัง" }, 429, {
      "Retry-After": String(retryAfter),
    });
  }
  if (!isErpConfigured()) return jsonError(503, "ยังไม่ได้ตั้งค่าฐานข้อมูล ERP");

  try {
    const data = await getEnvWasteData(period);
    // Names, slips and baht only after the session check (never for anonymous).
    const [records, disposals] = user
      ? await Promise.all([
          listEnvRecordsWithNames("waste", period.start, period.end, null),
          listWasteDisposals(period.start, period.end, null),
        ])
      : [data.records, data.disposals];
    const buffer = await buildEnvWasteWorkbook({
      view: data.view,
      items: data.items,
      records,
      disposals,
      withNames: user !== null,
      generatedAt: new Date(),
    });
    if (user) {
      auditDataAccess(
        {
          action: "export",
          loginname: user.username,
          name: user.name,
          code: "dept-env:waste+names",
          fiscalYear: period.fiscalYear,
          villageId: period.month,
          rows: records.length + disposals.length,
        },
        requestMeta(request.headers),
      );
    }
    const filename = envWasteExcelFileName(data.view);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": XLSX_TYPE,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return routeErrorResponse(ROUTE, err);
  }
}
