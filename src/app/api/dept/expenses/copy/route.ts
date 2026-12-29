import { readJsonBody } from "@/lib/auth/admin-gate";
import { erpGate, erpHandle, erpJson } from "@/lib/erp/gate";
import { copyDeptExpenseMonth, parseCopyBody } from "@/lib/dept/expense";

/**
 * POST /api/dept/expenses/copy body { dept, fromMonth "YYYY-MM", toMonth "YYYY-MM" }
 *   -> 201 { rows } every live line of fromMonth copied into toMonth.
 * 400 when either month is after the current month (Asia/Bangkok): copy is
 * never allowed into a future month. 409 when toMonth already has lines,
 * 404 when fromMonth has none.
 * web-app admin / erp_admin / finance, or the department's unit_head
 * (403). Each new line audited.
 */
export async function POST(request: Request): Promise<Response> {
  const route = "api/dept/expenses/copy";
  const gate = await erpGate(request, route, { mutation: true });
  if (!gate.ok) return gate.response;
  return erpHandle(route, async () => {
    const input = parseCopyBody(await readJsonBody(request, 512));
    return erpJson({ rows: await copyDeptExpenseMonth(gate.actor, input) }, 201);
  });
}
