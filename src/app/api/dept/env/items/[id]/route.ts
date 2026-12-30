import { readJsonBody } from "@/lib/auth/admin-gate";
import { ErpError, erpAdminGate, erpHandle, erpJson, parseId } from "@/lib/erp/gate";
import { parseItemUpdateBody, updateWasteItem } from "@/lib/dept/env-waste";

const ROUTE = "api/dept/env/items/[id]";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/dept/env/items/{id} body { label, siteType|null, valueMax,
 * sortOrder, active, version } -> 200 { item }. Kind, code, unit and the
 * flesh/needle/glass split are fixed at creation (old records stay
 * readable); deactivate instead of delete. web-app admin / erp_admin only
 * (403); 404 unknown; 409 stale / duplicate label. Audited.
 */
export async function PATCH(request: Request, { params }: Ctx): Promise<Response> {
  const gate = await erpAdminGate(request, ROUTE, { mutation: true });
  if (!gate.ok) return gate.response;
  const id = parseId((await params).id);
  return erpHandle(ROUTE, async () => {
    if (id === null) throw new ErpError(404, "ไม่พบรายการ");
    const input = parseItemUpdateBody(await readJsonBody(request, 1024));
    return erpJson({ item: await updateWasteItem(gate.actor, id, input) });
  });
}
