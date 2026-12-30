import { readJsonBody } from "@/lib/auth/admin-gate";
import { erpGate, erpHandle, erpJson } from "@/lib/erp/gate";
import {
  createEnvRecord,
  envAccess,
  listEnvRecordsWithNames,
  loadEnvParams,
  parseCreateBody,
  parseEnvMonth,
  parseSection,
  priorMeterReadings,
} from "@/lib/dept/env";
import type { EnvMonthResponse } from "@/lib/dept/env-types";
import { daysInMonth, todayIsoDate } from "@/lib/kpi/fiscal-year";

const ROUTE = "api/dept/env/records";
const MAX_BODY = 16 * 1024;

/**
 * Daily logs of /dept/env (erp.env_daily_record, migration 007). Gate =
 * erpGate (approved login, no access-code auditors, ERP database
 * configured, rate limit, same-origin mutations, ERP roles re-read).
 *
 * GET  /api/dept/env/records?section=water&month=2026-12
 *   -> 200 EnvMonthResponse: parameters, the month's records WITH staff
 *   names (any approved login), the last meter readings before the month,
 *   and the caller's rights (edit / verify / admin).
 * POST /api/dept/env/records body { section, form, day "YYYY-MM-DD" (not
 *   in the future), data, idempotencyKey (UUID) } -> 201 { record } (200 on
 *   replay). web-app admin / erp_admin, or ERP recorder / unit_head of the
 *   section's org_unit (403 code=no_permission); 409 code=duplicate when
 *   the form of that day already exists (edit it instead).
 */
export async function GET(request: Request): Promise<Response> {
  const gate = await erpGate(request, ROUTE);
  if (!gate.ok) return gate.response;
  return erpHandle(ROUTE, async () => {
    const q = new URL(request.url).searchParams;
    const section = parseSection(q.get("section"));
    const month = parseEnvMonth(q.get("month"));
    const start = `${month}-01`;
    const end = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
    const [params, records, priorMeters, access] = await Promise.all([
      loadEnvParams(section),
      listEnvRecordsWithNames(section, start, end, gate.actor.sub),
      priorMeterReadings(section, start),
      envAccess(gate.actor, section),
    ]);
    const body: EnvMonthResponse = { section, month, today: todayIsoDate(), params, records, priorMeters, access };
    return erpJson(body);
  });
}

export async function POST(request: Request): Promise<Response> {
  const gate = await erpGate(request, ROUTE, { mutation: true });
  if (!gate.ok) return gate.response;
  return erpHandle(ROUTE, async () => {
    const input = await parseCreateBody(await readJsonBody(request, MAX_BODY));
    const record = await createEnvRecord(gate.actor, input);
    return erpJson({ record }, 201);
  });
}
