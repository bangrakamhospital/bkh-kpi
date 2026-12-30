import { readJsonBody } from "@/lib/auth/admin-gate";
import { ErpError, erpGate, erpHandle, erpJson, parseId } from "@/lib/erp/gate";
import { parseVersionOnly, verifyWasteDisposal } from "@/lib/dept/env-waste";

const ROUTE = "api/dept/env/disposals/[id]/verify";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/dept/env/disposals/{id}/verify body { version } -> 200 { disposal }
 * Supervisor sign-off (ผู้ควบคุม): web-app admin / erp_admin, or ERP
 * unit_head of ENV_WASTE; never the row's last editor (403 self_verify).
 * 409 stale / already verified. Audited.
 */
export async function POST(request: Request, { params }: Ctx): Promise<Response> {
  const gate = await erpGate(request, ROUTE, { mutation: true });
  if (!gate.ok) return gate.response;
  const id = parseId((await params).id);
  return erpHandle(ROUTE, async () => {
    if (id === null) throw new ErpError(404, "ไม่พบรายการ");
    const { version } = parseVersionOnly(await readJsonBody(request, 256));
    return erpJson({ disposal: await verifyWasteDisposal(gate.actor, id, version) });
  });
}
