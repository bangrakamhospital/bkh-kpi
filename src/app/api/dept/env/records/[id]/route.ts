import { readJsonBody } from "@/lib/auth/admin-gate";
import { ErpError, erpGate, erpHandle, erpJson, parseId } from "@/lib/erp/gate";
import { deleteEnvRecord, parseUpdateBody, parseVersionBody, updateEnvRecord } from "@/lib/dept/env";

const ROUTE = "api/dept/env/records/[id]";
const MAX_BODY = 16 * 1024;

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH  /api/dept/env/records/{id} body { data, version } -> 200 { record }
 *   (clears a supervisor verification)
 * DELETE /api/dept/env/records/{id} body { version } -> 200 { ok: true } (soft delete)
 * web-app admin / erp_admin, or ERP recorder / unit_head of the RECORD's
 * section (403); 404 unknown / deleted; 409 stale version. Audited.
 */
export async function PATCH(request: Request, { params }: Ctx): Promise<Response> {
  const gate = await erpGate(request, ROUTE, { mutation: true });
  if (!gate.ok) return gate.response;
  const id = parseId((await params).id);
  return erpHandle(ROUTE, async () => {
    if (id === null) throw new ErpError(404, "ไม่พบรายการ");
    const input = parseUpdateBody(await readJsonBody(request, MAX_BODY));
    return erpJson({ record: await updateEnvRecord(gate.actor, id, input) });
  });
}

export async function DELETE(request: Request, { params }: Ctx): Promise<Response> {
  const gate = await erpGate(request, ROUTE, { mutation: true });
  if (!gate.ok) return gate.response;
  const id = parseId((await params).id);
  return erpHandle(ROUTE, async () => {
    if (id === null) throw new ErpError(404, "ไม่พบรายการ");
    const { version } = parseVersionBody(await readJsonBody(request, 256));
    await deleteEnvRecord(gate.actor, id, version);
    return erpJson({ ok: true });
  });
}
