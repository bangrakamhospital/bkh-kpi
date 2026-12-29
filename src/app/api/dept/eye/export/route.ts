import type { NextRequest } from "next/server";
import { connection } from "next/server";

import { adminRateLimit } from "@/lib/auth/admin-gate";
import { auditDataAccess } from "@/lib/auth/audit";
import { requireSession } from "@/lib/auth/guard";
import { authJson, clientIp, requestMeta } from "@/lib/auth/request";
import { deptAccess, deptExpenseMonthTotals, listDeptExpenses } from "@/lib/dept/expense";
import type { DeptExpenseMonthTotal, DeptExpenseRow } from "@/lib/dept/expense-types";
import { isErpConfigured } from "@/lib/erp/db";
import { erpGate } from "@/lib/erp/gate";
import { getEyeCounts, getEyeDailyOps, getEyeFinance, resolveEyePeriod } from "@/lib/kpi/dept-eye";
import { buildEyeWorkbook, eyeExcelFileName } from "@/lib/kpi/dept-eye-excel";
import { buildEyeFinanceView, type EyeFinanceView } from "@/lib/kpi/dept-eye-finance-view";
import type { EyePeriod } from "@/lib/kpi/dept-eye-types";
import { jsonError, routeErrorResponse } from "@/lib/kpi/screening-api";

const ROUTE = "api/dept/eye/export";
const DEPT = "eye";
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * GET /api/dept/eye/export?fy=2570&m=2026-11 (or m=all)
 * -> .xlsx of /dept/eye for the period, never more than the page shows to
 *    the same user (same loaders, same checks, re-done here server-side):
 *  - anyone: counts / diagnoses (getEyeCounts, already suppressed: "ปกปิด");
 *    month view: no per-day operations at all
 *  - approved login (as EyeDailyOpsSection / EyeFinanceSection): + exact
 *    operations per day of the month (getEyeDailyOps), revenue, monthly
 *    revenue vs expense totals (buildEyeFinanceView)
 *  - department view right (as GET /api/dept/expenses: erpGate +
 *    deptAccess("eye").view): + per-person expense lines
 * Always `private, no-store`. Exports with finance or daily operations
 * are audit-logged (aggregate identifiers only). Rate limit 120/min per user or IP (429).
 * Errors: JSON { error } 400 / 429 / 500.
 */
export async function GET(request: NextRequest): Promise<Response> {
  await connection();
  const q = request.nextUrl.searchParams;
  const resolved = resolveEyePeriod(q.get("fy") ?? undefined, q.get("m") ?? undefined);
  if (!resolved.ok) return jsonError(400, resolved.error);
  const period = resolved.period;

  // Same rule as the page (hasApprovedSession): any failure = anonymous.
  const session = await requireSession(ROUTE);
  const user = session.ok ? session.user : null;

  const retryAfter = adminRateLimit(`dept-eye-export|${user ? user.username : clientIp(request.headers)}`);
  if (retryAfter > 0) {
    return authJson({ error: "เรียกใช้งานถี่เกินไป กรุณาลองใหม่ภายหลัง" }, 429, {
      "Retry-After": String(retryAfter),
    });
  }

  try {
    const counts = await getEyeCounts(period);
    // Login only, loaded after the session check (never for anonymous).
    const dailyOps = user && period.month ? await getEyeDailyOps(period) : null;
    const finance = user ? await loadFinance(period) : null;
    const expenseLines = user && finance ? await loadExpenseLines(request, period) : null;
    const buffer = await buildEyeWorkbook({
      period,
      counts,
      dailyOps,
      finance,
      expenseLines,
      generatedAt: new Date(),
    });
    if (user && (finance || dailyOps)) {
      const parts = [finance && "finance", dailyOps && "daily-ops", expenseLines && "expense-lines"].filter(Boolean);
      auditDataAccess(
        {
          action: "export",
          loginname: user.username,
          name: user.name,
          code: `dept-eye:${parts.join("+")}`,
          fiscalYear: period.fiscalYear,
          villageId: period.month,
          rows: expenseLines
            ? expenseLines.length
            : finance
              ? finance.monthRows.length
              : (dailyOps?.buckets.length ?? 0),
        },
        requestMeta(request.headers),
      );
    }
    // ASCII only, built from the validated period -> no header injection.
    const filename = eyeExcelFileName(period);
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

/** Finance view as EyeFinanceSection (expense totals null when the ERP is unavailable). */
async function loadFinance(period: EyePeriod): Promise<EyeFinanceView> {
  const fin = await getEyeFinance(period.fiscalYear);
  let expenses: DeptExpenseMonthTotal[] | null = null;
  if (isErpConfigured()) {
    try {
      expenses = await deptExpenseMonthTotals(DEPT, period.fiscalYear);
    } catch {
      expenses = null;
    }
  }
  return buildEyeFinanceView(fin, expenses, period);
}

/**
 * Per-person lines of the period, only for the department view right
 * (same gate and check as GET /api/dept/expenses; ExpenseManager shows the
 * selected month, or every line of the fiscal year). null = not allowed /
 * not available.
 */
async function loadExpenseLines(request: Request, period: EyePeriod): Promise<DeptExpenseRow[] | null> {
  if (!isErpConfigured()) return null;
  const gate = await erpGate(request, ROUTE);
  if (!gate.ok) return null;
  try {
    if (!(await deptAccess(gate.actor, DEPT)).view) return null;
    const rows = await listDeptExpenses(DEPT, period.fiscalYear);
    return period.month ? rows.filter((r) => r.month === period.month) : rows;
  } catch {
    return null;
  }
}
