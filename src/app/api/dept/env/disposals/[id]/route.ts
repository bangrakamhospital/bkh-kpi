import { readJsonBody } from "@/lib/auth/admin-gate";
import { ErpError, erpGate, erpHandle, erpJson, parseId } from "@/lib/erp/gate";
import { deleteWasteDisposal, parseDisposalUpdateBody, parseVersionOnly, updateWasteDisposal } from "@/lib/dept/env-waste";

const ROUTE = "api/dept/env/disposals/[id]";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH  /api/dept/env/disposals/{id} body { day, bookNo, docNo,
 *   contractorId, weightKg, amount, note, version } -> 200 { disposal }
 *   (clears a supervisor verification)
 * DELETE /api/dept/env/disposals/{id} body { version } -> 200 { ok: true } (soft delete)
 * web-app admin / erp_admin, or ERP recorder / unit_head of ENV_WASTE
 * (403); 404 unknown / deleted; 409 stale version / duplicate slip. Audited.
 */
export async function PATCH(request: Request, { params }: Ctx): Promise<Response> {
  const gate = await erpGate(request, ROUTE, { mutation: true });
  if (!gate.ok) return gate.response;
  const id = parseId((await params).id);
  return erpHandle(ROUTE, async () => {
    if (id === null) throw new ErpError(404, "ไม่พบรายการ");
    const input = parseDisposalUpdateBody(await readJsonBody(request, 4 * 1024));
    return erpJson({ disposal: await updateWasteDisposal(gate.actor, id, input) });
  });
}

export async function DELETE(request: Request, { params }: Ctx): Promise<Response> {
  const gate = await erpGate(request, ROUTE, { mutation: true });
  if (!gate.ok) return gate.response;
  const id = parseId((await params).id);
  return erpHandle(ROUTE, async () => {
    if (id === null) throw new ErpError(404, "ไม่พบรายการ");
    const { version } = parseVersionOnly(await readJsonBody(request, 256));
    await deleteWasteDisposal(gate.actor, id, version);
    return erpJson({ ok: true });
  });
}
