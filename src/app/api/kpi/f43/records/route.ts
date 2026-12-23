import type { NextRequest } from "next/server";

import { auditDataAccess } from "@/lib/auth/audit";
import { requireSession } from "@/lib/auth/guard";
import { requestMeta } from "@/lib/auth/request";
import {
  F43_LIST_LIMIT,
  getF43Records,
  parseF43RecordQuery,
  recordAuditScope,
} from "@/lib/kpi/f43-records";
import type { F43RecordList } from "@/lib/kpi/f43-types";
import { fiscalYearOf } from "@/lib/kpi/fiscal-year";
import { jsonError, routeErrorResponse } from "@/lib/kpi/screening-api";

const ROUTE = "api/kpi/f43/records";

/**
 * GET /api/kpi/f43/records?from=2026-11-01&to=2026-11-30&u=<unit|*>&file=<FILE>&check=<checkId>
 * -> 200 F43RecordList: the HOSxP records failing one check of "ตรวจ 43
 *    แฟ้ม" (same condition / range / unit as the count on /f43), first
 *    F43_LIST_LIMIT rows + the total. HN, date, VN/AN, unit, offending
 *    value only (no name / CID / address / phone).
 *
 * Patient-identifiable (HN): login required (401 without an approved
 * session, 503 when auth is not configured), `Cache-Control: private,
 * no-store`, never cached server-side, each success audit-logged
 * (no HN). 400 invalid params, 500 HOSxP error.
 */
export async function GET(request: NextRequest): Promise<Response> {
  // Login required (patient-identifiable data). Checked here, not only in UI.
  const auth = await requireSession(ROUTE);
  if (!auth.ok) return auth.response;

  const parsed = parseF43RecordQuery(request.nextUrl.searchParams);
  if (!parsed.ok) return jsonError(400, parsed.error);

  try {
    const q = parsed.value;
    const body: F43RecordList = await getF43Records(q, F43_LIST_LIMIT);
    auditDataAccess(
      {
        action: "persons",
        loginname: auth.user.username,
        name: auth.user.name,
        code: `f43:${q.file}:${q.check}`,
        fiscalYear: fiscalYearOf(q.range.from),
        villageId: recordAuditScope(q),
        rows: body.rows.length,
      },
      requestMeta(request.headers),
    );
    return Response.json(body, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return routeErrorResponse(ROUTE, err);
  }
}
