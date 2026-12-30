import { readJsonBody } from "@/lib/auth/admin-gate";
import { ErpError, erpGate, erpHandle, erpJson, parseId } from "@/lib/erp/gate";
import { parseVersionBody, verifyEnvRecord } from "@/lib/dept/env";

const ROUTE = "api/dept/env/records/[id]/verify";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/dept/env/records/{id}/verify body { version } -> 200 { record }
 * Supervisor sign-off (ผู้ควบคุม): web-app admin / erp_admin, or ERP
 * unit_head of the record's section; never the record's last editor
 * (403 code=self_verify). 409 stale / already verified. Audited.
 */
export async function POST(request: Request, { params }: Ctx): Promise<Response> {
  const gate = await erpGate(request, ROUTE, { mutation: true });
  if (!gate.ok) return gate.response;
  const id = parseId((await params).id);
  return erpHandle(ROUTE, async () => {
    if (id === null) throw new ErpError(404, "ไม่พบรายการ");
    const { version } = parseVersionBody(await readJsonBody(request, 256));
    return erpJson({ record: await verifyEnvRecord(gate.actor, id, version) });
  });
}
