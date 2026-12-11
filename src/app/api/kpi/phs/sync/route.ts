import { adminError, adminMutationGate, readJsonBody } from "@/lib/auth/admin-gate";
import { authJson, logSafe, requestMeta } from "@/lib/auth/request";
import { isErpConfigured } from "@/lib/erp/db";
import { fiscalYearOf, todayIsoDate } from "@/lib/kpi/fiscal-year";
import { invalidateProvinceCache, syncProvince } from "@/lib/kpi/phs/province-sync";

/**
 * POST /api/kpi/phs/sync   (admin only, same-origin)
 *   body (optional, application/json): { "fiscalYear": 2569 }
 *   default = current fiscal year (Asia/Bangkok)
 * Pulls the provincial KPI data (kpi.plkhealth.go.th) now, stores a new
 * snapshot when it changed and expires the /hospital province cache.
 * -> 200 { status: "stored" | "unchanged" | "failed", kpiCount,
 *          reportCount, errorCode? }   ("failed" = province unreachable /
 *          unexpected shape: nothing stored, the old snapshot stays)
 *    400 bad body / year, 401/403/429 gate, 503 ERP database not
 *    configured or down. `private, no-store`.
 */

const ROUTE = "api/kpi/phs/sync";
const MIN_FISCAL_YEAR = 2569;

export async function POST(request: Request): Promise<Response> {
  const gate = await adminMutationGate(request, ROUTE);
  if (!gate.ok) return gate.response;
  if (!isErpConfigured()) return adminError(503, "ยังไม่ได้ตั้งค่าฐานข้อมูล ERP");

  const currentFy = fiscalYearOf(todayIsoDate());
  let fiscalYear = currentFy;
  const hasBody = (request.headers.get("content-length") ?? "0") !== "0";
  if (hasBody) {
    const body = await readJsonBody(request);
    const raw = (body as { fiscalYear?: unknown } | undefined)?.fiscalYear;
    if (body === undefined || (raw !== undefined && typeof raw !== "number")) {
      return adminError(400, "รูปแบบคำขอไม่ถูกต้อง");
    }
    if (typeof raw === "number") fiscalYear = raw;
  }
  if (!Number.isInteger(fiscalYear) || fiscalYear < MIN_FISCAL_YEAR || fiscalYear > currentFy) {
    return adminError(400, `ปีงบประมาณต้องอยู่ในช่วง ${MIN_FISCAL_YEAR} ถึง ${currentFy}`);
  }

  try {
    const result = await syncProvince(fiscalYear, "admin");
    invalidateProvinceCache();
    const meta = requestMeta(request.headers);
    console.info(
      `[audit] ${new Date().toISOString()} action=phs_sync user=${logSafe(gate.admin.username)} fy=${fiscalYear} status=${result.status} ip=${logSafe(meta.ip)}`,
    );
    return authJson(result);
  } catch (err) {
    const code = (err as { code?: unknown })?.code;
    console.error(
      `[${ROUTE}] failed (${typeof code === "string" ? code : err instanceof Error ? err.name : "error"})`,
    );
    return adminError(503, "บันทึกข้อมูลไม่สำเร็จ ฐานข้อมูล ERP ไม่พร้อมใช้งาน");
  }
}
