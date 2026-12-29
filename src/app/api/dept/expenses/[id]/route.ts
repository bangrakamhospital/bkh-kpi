import { readJsonBody } from "@/lib/auth/admin-gate";
import { ErpError, erpGate, erpHandle, erpJson, parseId } from "@/lib/erp/gate";
import {
  deleteDeptExpense,
  parseDeleteBody,
  parseUpdateBody,
  updateDeptExpense,
} from "@/lib/dept/expense";

const MAX_BODY = 4 * 1024;

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH  /api/dept/expenses/{id} body { item, personName?, amount, note?, version }
 *   -> 200 { row }
 * DELETE /api/dept/expenses/{id} body { version } -> 200 { ok: true } (soft delete)
 * web-app admin / erp_admin / finance, or the unit_head of the LINE's
 * department (403); 404 unknown / deleted;
 * 409 stale version or duplicate line. Audited in erp.audit_log.
 */
export async function PATCH(request: Request, { params }: Ctx): Promise<Response> {
  const route = "api/dept/expenses/[id]";
  const gate = await erpGate(request, route, { mutation: true });
  if (!gate.ok) return gate.response;
  const id = parseId((await params).id);
  return erpHandle(route, async () => {
    if (id === null) throw new ErpError(404, "ไม่พบรายการ");
    const input = parseUpdateBody(await readJsonBody(request, MAX_BODY));
    return erpJson({ row: await updateDeptExpense(gate.actor, id, input) });
  });
}

export async function DELETE(request: Request, { params }: Ctx): Promise<Response> {
  const route = "api/dept/expenses/[id]";
  const gate = await erpGate(request, route, { mutation: true });
  if (!gate.ok) return gate.response;
  const id = parseId((await params).id);
  return erpHandle(route, async () => {
    if (id === null) throw new ErpError(404, "ไม่พบรายการ");
    const { version } = parseDeleteBody(await readJsonBody(request, 256));
    await deleteDeptExpense(gate.actor, id, version);
    return erpJson({ ok: true });
  });
}
