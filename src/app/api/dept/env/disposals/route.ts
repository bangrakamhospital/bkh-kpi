import { readJsonBody } from "@/lib/auth/admin-gate";
import { erpGate, erpHandle, erpJson } from "@/lib/erp/gate";
import { createWasteDisposal, parseDisposalCreateBody } from "@/lib/dept/env-waste";

const ROUTE = "api/dept/env/disposals";

/**
 * POST /api/dept/env/disposals body { day "YYYY-MM-DD" (not in the
 * future), bookNo, docNo, contractorId|null, weightKg > 0, amount|null
 * (baht), note, idempotencyKey (UUID) } -> 201 { disposal } (replay of the
 * same key returns the first row). ทะเบียนส่งขยะติดเชื้อไปกำจัด.
 * web-app admin / erp_admin, or ERP recorder / unit_head of ENV_WASTE
 * (403 no_permission); 409 duplicate = same เล่มที่/เลขที่ already live.
 * Audited (env_disposal_create).
 */
export async function POST(request: Request): Promise<Response> {
  const gate = await erpGate(request, ROUTE, { mutation: true });
  if (!gate.ok) return gate.response;
  return erpHandle(ROUTE, async () => {
    const input = parseDisposalCreateBody(await readJsonBody(request, 4 * 1024));
    return erpJson({ disposal: await createWasteDisposal(gate.actor, input) }, 201);
  });
}
