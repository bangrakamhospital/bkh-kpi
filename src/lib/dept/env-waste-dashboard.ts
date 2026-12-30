import "server-only";

import type { DeptPeriod } from "./period";
import { listEnvRecords } from "./env";
import type { EnvRecord } from "./env-types";
import { listWasteDisposalsPublic } from "./env-waste";
import { loadWasteItems } from "./env-waste-items";
import type { WasteDisposalPublic, WasteItem } from "./env-waste-types";
import { buildEnvWasteView, type EnvWasteView } from "./env-waste-view";

/**
 * Public data of the "waste" section for /dept/env and its Excel export:
 * item lists, daily records WITHOUT staff names, disposal day + kg only,
 * and the aggregated view. Not cached (staff save values all day; small
 * tables).
 */
export interface EnvWasteData {
  items: WasteItem[];
  records: EnvRecord[];
  disposals: WasteDisposalPublic[];
  view: EnvWasteView;
}

export async function getEnvWasteData(period: DeptPeriod): Promise<EnvWasteData> {
  const [items, records, disposals] = await Promise.all([
    loadWasteItems(),
    listEnvRecords("waste", period.start, period.end),
    listWasteDisposalsPublic(period.start, period.end),
  ]);
  return { items, records, disposals, view: buildEnvWasteView(period, items, records, disposals) };
}
