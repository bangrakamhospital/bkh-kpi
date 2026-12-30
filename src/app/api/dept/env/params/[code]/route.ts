import { readJsonBody } from "@/lib/auth/admin-gate";
import { erpAdminGate, erpHandle, erpJson } from "@/lib/erp/gate";
import { parseParamBody, parseParamCode, updateEnvParam } from "@/lib/dept/env";

const ROUTE = "api/dept/env/params/[code]";

type Ctx = { params: Promise<{ code: string }> };

/**
 * PATCH /api/dept/env/params/{code} body { normalMin|null, normalMax|null, version }
 * -> 200 { param }. Normal range of a water-quality parameter (erp.env_param).
 * web-app admin / erp_admin only (403); 404 unknown; 409 stale. Audited.
 */
export async function PATCH(request: Request, { params }: Ctx): Promise<Response> {
  const gate = await erpAdminGate(request, ROUTE, { mutation: true });
  if (!gate.ok) return gate.response;
  const raw = (await params).code;
  return erpHandle(ROUTE, async () => {
    const code = parseParamCode(raw);
    const input = parseParamBody(await readJsonBody(request, 512));
    return erpJson({ param: await updateEnvParam(gate.actor, code, input) });
  });
}
