import { erpGate, erpHandle, erpJson } from "@/lib/erp/gate";
import { envAccess, listEnvRecordsWithNames, parseEnvMonth } from "@/lib/dept/env";
import { listWasteDisposals } from "@/lib/dept/env-waste";
import { loadWasteItems } from "@/lib/dept/env-waste-items";
import type { EnvWasteMonthResponse } from "@/lib/dept/env-waste-types";
import { daysInMonth, todayIsoDate } from "@/lib/kpi/fiscal-year";

const ROUTE = "api/dept/env/waste";

/**
 * GET /api/dept/env/waste?month=2026-12 -> 200 EnvWasteMonthResponse
 * Data of the waste entry page for one month: every item list entry
 * (inactive too), the month's waste records and disposal register rows
 * WITH staff names, slip numbers and baht (any approved login; gate =
 * erpGate: no access-code auditors, rate limit, ERP roles re-read), and
 * the caller's rights on section "waste" (ERP org_unit ENV_WASTE).
 * Mutations: /api/dept/env/records (daily forms), /api/dept/env/disposals.
 */
export async function GET(request: Request): Promise<Response> {
  const gate = await erpGate(request, ROUTE);
  if (!gate.ok) return gate.response;
  return erpHandle(ROUTE, async () => {
    const month = parseEnvMonth(new URL(request.url).searchParams.get("month"));
    const start = `${month}-01`;
    const end = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
    const [items, records, disposals, access] = await Promise.all([
      loadWasteItems(),
      listEnvRecordsWithNames("waste", start, end, gate.actor.sub),
      listWasteDisposals(start, end, gate.actor.sub),
      envAccess(gate.actor, "waste"),
    ]);
    const body: EnvWasteMonthResponse = { month, today: todayIsoDate(), items, records, disposals, access };
    return erpJson(body);
  });
}
