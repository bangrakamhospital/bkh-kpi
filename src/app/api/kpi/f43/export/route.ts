import type { NextRequest } from "next/server";

import { auditDataAccess } from "@/lib/auth/audit";
import { requireSession } from "@/lib/auth/guard";
import { requestMeta } from "@/lib/auth/request";
import { buildF43RecordsWorkbook } from "@/lib/kpi/f43-excel";
import {
  F43_EXPORT_LIMIT,
  getF43Records,
  parseF43RecordQuery,
  recordAuditScope,
} from "@/lib/kpi/f43-records";
import { fiscalYearOf } from "@/lib/kpi/fiscal-year";
import { jsonError, routeErrorResponse } from "@/lib/kpi/screening-api";

const ROUTE = "api/kpi/f43/export";
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * GET /api/kpi/f43/export?from=&to=&u=&file=&check= (same params as
 * /api/kpi/f43/records) -> .xlsx of the records failing one check (first
 * F43_EXPORT_LIMIT rows). Patient-identifiable (HN): login required,
 * `private, no-store`, never cached, each success audit-logged (no HN).
 */
export async function GET(request: NextRequest): Promise<Response> {
  // Login required (patient-identifiable data). Checked here, not only in UI.
  const auth = await requireSession(ROUTE);
  if (!auth.ok) return auth.response;

  const parsed = parseF43RecordQuery(request.nextUrl.searchParams);
  if (!parsed.ok) return jsonError(400, parsed.error);

  try {
    const q = parsed.value;
    const data = await getF43Records(q, F43_EXPORT_LIMIT);
    const buffer = await buildF43RecordsWorkbook(data);
    auditDataAccess(
      {
        action: "export",
        loginname: auth.user.username,
        name: auth.user.name,
        code: `f43:${q.file}:${q.check}`,
        fiscalYear: fiscalYearOf(q.range.from),
        villageId: recordAuditScope(q),
        rows: data.rows.length,
      },
      requestMeta(request.headers),
    );
    // ASCII only, from validated registry codes and ISO dates -> no header injection.
    const safe = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "");
    const filename = `f43-${safe(q.file)}-${safe(q.check)}-${q.range.from}-${q.range.to}.xlsx`;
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
