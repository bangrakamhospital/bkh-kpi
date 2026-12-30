import "server-only";

import type { DeptPeriod } from "./period";
import { listEnvRecords, loadEnvParams, priorMeterReadings } from "./env";
import type { EnvParam, EnvRecord, PriorMeterReadings } from "./env-types";
import { buildEnvWaterView, type EnvWaterView } from "./env-view";

/**
 * Public data of the "water" section for /dept/env and its Excel export:
 * parameters, records WITHOUT staff names, prior meter readings, and the
 * aggregated view. Not cached: staff save new values all day and the
 * tables are small (≤ 4 records per day).
 */
export interface EnvWaterData {
  params: EnvParam[];
  records: EnvRecord[];
  priorMeters: PriorMeterReadings;
  view: EnvWaterView;
}

export async function getEnvWaterData(period: DeptPeriod): Promise<EnvWaterData> {
  const [params, records, priorMeters] = await Promise.all([
    loadEnvParams("water"),
    listEnvRecords("water", period.start, period.end),
    priorMeterReadings("water", period.start),
  ]);
  return { params, records, priorMeters, view: buildEnvWaterView(period, params, records, priorMeters) };
}
