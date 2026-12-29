import { readJsonBody } from "@/lib/auth/admin-gate";
import { erpGate, erpHandle, erpJson } from "@/lib/erp/gate";
import {
  createDeptExpense,
  listDeptExpenses,
  parseCreateBody,
  parseDept,
  parseFiscalYearParam,
  requireDeptView,
} from "@/lib/dept/expense";
import type { DeptExpenseListResponse } from "@/lib/dept/expense-types";
import { findActiveDept } from "@/lib/dept/registry";

const MAX_BODY = 4 * 1024;

/**
 * Manual department expenses (erp.dept_expense). Gate = erpGate (approved
 * login, no access-code auditors, ERP database configured, rate limit,
 * same-origin mutations, ERP roles re-read per request).
 *
 * GET  /api/dept/expenses?dept=eye&fy=2570
 *   -> 200 DeptExpenseListResponse (lines with person names)
 *   web-app admin / erp_admin / finance / director (every department) or
 *   the ERP unit_head of the department's org_unit (that department); 403
 *   code=no_permission otherwise. canEdit: director = false.
 * POST /api/dept/expenses body { dept, month "YYYY-MM", item, personName?,
 *   amount, note?, idempotencyKey (UUID) } -> 201 { row } (200 on replay)
 *   web-app admin / erp_admin / finance, or the department's unit_head
 *   (403 code=no_permission); 409 duplicate line.
 */
export async function GET(request: Request): Promise<Response> {
  const route = "api/dept/expenses";
  const gate = await erpGate(request, route);
  if (!gate.ok) return gate.response;
  return erpHandle(route, async () => {
    const q = new URL(request.url).searchParams;
    const dept = parseDept(q.get("dept"));
    const fiscalYear = parseFiscalYearParam(q.get("fy"));
    const access = await requireDeptView(gate.actor, dept);
    const body: DeptExpenseListResponse = {
      dept,
      fiscalYear,
      rows: await listDeptExpenses(dept, fiscalYear),
      canEdit: access.edit,
      defaultItem: findActiveDept(dept)?.defaultExpenseItem ?? "",
    };
    return erpJson(body);
  });
}

export async function POST(request: Request): Promise<Response> {
  const route = "api/dept/expenses";
  const gate = await erpGate(request, route, { mutation: true });
  if (!gate.ok) return gate.response;
  return erpHandle(route, async () => {
    const input = parseCreateBody(await readJsonBody(request, MAX_BODY));
    const row = await createDeptExpense(gate.actor, input);
    return erpJson({ row }, 201);
  });
}
