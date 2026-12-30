import { readJsonBody } from "@/lib/auth/admin-gate";
import { erpAdminGate, erpGate, erpHandle, erpJson, isErpAdmin } from "@/lib/erp/gate";
import { createWasteItem, parseItemCreateBody } from "@/lib/dept/env-waste";
import { loadWasteItems } from "@/lib/dept/env-waste-items";
import type { EnvWasteItemsResponse } from "@/lib/dept/env-waste-types";

const ROUTE = "api/dept/env/items";

/**
 * Item lists of the waste section (erp.env_waste_item, migration 008):
 * hospital units, hazardous items, external sites (Tuesday round),
 * disposal contractors. Site / contractor names live only in the database.
 *
 * GET  -> 200 EnvWasteItemsResponse (any approved login; erpGate)
 * POST body { kind, label, unit?, split?, siteType?, valueMax?, sortOrder? }
 *   -> 201 { item } (code generated from the id). web-app admin /
 *   erp_admin only (403); 409 duplicate label in the kind. Audited.
 */
export async function GET(request: Request): Promise<Response> {
  const gate = await erpGate(request, ROUTE);
  if (!gate.ok) return gate.response;
  return erpHandle(ROUTE, async () => {
    const body: EnvWasteItemsResponse = { items: await loadWasteItems(), admin: isErpAdmin(gate.actor) };
    return erpJson(body);
  });
}

export async function POST(request: Request): Promise<Response> {
  const gate = await erpAdminGate(request, ROUTE, { mutation: true });
  if (!gate.ok) return gate.response;
  return erpHandle(ROUTE, async () => {
    const input = parseItemCreateBody(await readJsonBody(request, 1024));
    return erpJson({ item: await createWasteItem(gate.actor, input) }, 201);
  });
}
