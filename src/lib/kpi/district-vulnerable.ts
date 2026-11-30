import "server-only";

import type { RowDataPacket } from "mysql2";
import { cacheLife, cacheTag, io } from "next/cache";

import { hdcQuery } from "@/lib/db/hdc";
import { HisQueryError } from "@/lib/db/read-only-pool";
import {
  DISTRICT_CODE,
  DISTRICT_TAMBONS,
  HDC_UNIT_HOSPCODES,
} from "@/lib/kpi/district-areas";
import {
  num,
  settleLimited,
  toVillage,
  UNIT_NAME,
  villageKey,
} from "@/lib/kpi/district-pp";
import type { DistrictPpVillage } from "@/lib/kpi/district-pp-types";
import {
  suppressAreaCounts,
  suppressVillageCounts,
  VULNERABLE_INDICATORS,
  type VulnerableArea,
  type VulnerableCode,
  type VulnerableCoverage,
  type VulnerableSummary,
  type VulnerableVillageRow,
} from "@/lib/kpi/district-vulnerable-items";
import { fiscalYearRange, todayIsoDate } from "@/lib/kpi/fiscal-year";
import { suppressTambonTotals } from "@/lib/kpi/small-cell";
import {
  DISTRICT_PP_UNIT_LAST_SERVICE_SQL,
  DISTRICT_PP_VILLAGES_SQL,
} from "@/lib/kpi/sql/district-pp-hdc";
import {
  DISTRICT_ADL_UNITS_SQL,
  DISTRICT_DISABILITY_UNITS_SQL,
  DISTRICT_VULNERABLE_SQL,
} from "@/lib/kpi/sql/district-vulnerable-hdc";
import {
  hdcDateToIso,
  type HdcScreeningSqlContext,
} from "@/lib/kpi/sql/hdc-common";

/**
 * Vulnerable groups per village unit, tambon and district (HDC 43 files
 * ONLY). Exact counts stay in this module: everything returned has been
 * through the small-cell rules. Rules: docs/kpi/district-vulnerable.md.
 */

export const DISTRICT_VULNERABLE_CACHE_TAG = "kpi:district-vulnerable";

/** See DB_CONCURRENCY in ./district-pp. */
const DB_CONCURRENCY = 2;

const SOURCE_ERROR =
  "ตรวจสอบไม่ได้ว่าหน่วยบริการใดส่งข้อมูล จึงไม่แสดงตัวเลขของรายการนี้";

/**
 * Same rendering contract as getDistrictPpSummary: `await io()` first,
 * render inside <Suspense>, cached per (fiscalYear, closed, dataAsOf).
 * Throws when the main query failed.
 */
export async function getVulnerableSummary(
  fiscalYear: number,
): Promise<VulnerableSummary> {
  await io();
  const today = todayIsoDate();
  const range = fiscalYearRange(fiscalYear);
  const closed = today > range.end;
  return loadVulnerableSummary(fiscalYear, closed, closed ? range.end : today);
}

interface CountRow extends RowDataPacket {
  vid: string;
  hospcode: string;
  residents: number | string;
  assessed: number | string | null;
  homebound: number | string | null;
  bedbound: number | string | null;
  disabled: number | string | null;
  total: number | string | null;
}

interface UnitRow extends RowDataPacket {
  hospcode: string;
  last_update?: string | null;
  last_date?: string | null;
}

interface VillageRow extends RowDataPacket {
  vid: string;
  hospcode: string;
}

interface Counts {
  village: DistrictPpVillage;
  residents: number;
  assessed: number;
  done: Record<VulnerableCode, number>;
}

function logError(part: string, err: unknown): void {
  const name = err instanceof Error ? err.name : "UnknownError";
  const driverCode = err instanceof HisQueryError ? (err.code ?? "") : "";
  console.error(
    `[kpi/district-vulnerable] ${part} failed: ${name}${driverCode ? ` (${driverCode})` : ""}`,
  );
}

function unitsCoverage(
  units: readonly string[],
  sent: ReadonlySet<string>,
): VulnerableCoverage {
  const n = units.filter((u) => sent.has(u)).length;
  if (n === 0) return "none";
  return n === units.length ? "full" : "partial";
}

/** Coverage of the total, which needs both source files. */
function bothCoverage(
  a: VulnerableCoverage,
  b: VulnerableCoverage,
): VulnerableCoverage {
  if (a === "none" && b === "none") return "none";
  return a === "full" && b === "full" ? "full" : "partial";
}

/**
 * ADL shares are per assessed person, so partial coverage only narrows the
 * group. Disability / total are per resident: comparable only when every
 * responsible unit sent its file.
 */
function rateOf(
  code: VulnerableCode,
  coverage: VulnerableCoverage,
  done: number | null,
  target: number | null,
): number | null {
  if (done === null || !target || coverage === "none") return null;
  const perResident = code === "DISABLED" || code === "TOTAL";
  if (perResident && coverage !== "full") return null;
  return (done / target) * 100;
}

const usesAssessed = (code: VulnerableCode) =>
  code === "ADL_HOME" || code === "ADL_BED";

async function loadVulnerableSummary(
  fiscalYear: number,
  closed: boolean,
  dataAsOf: string,
): Promise<VulnerableSummary> {
  "use cache";
  cacheTag(DISTRICT_VULNERABLE_CACHE_TAG);

  const range = fiscalYearRange(fiscalYear);
  const ctx: HdcScreeningSqlContext = {
    periodStart: range.start,
    countFrom: range.start,
    dataAsOf,
  };

  const jobs: { label: string; run: () => Promise<RowDataPacket[]> }[] = [
    {
      label: "counts",
      run: () =>
        hdcQuery<CountRow>(
          DISTRICT_VULNERABLE_SQL.sql,
          DISTRICT_VULNERABLE_SQL.buildParams(ctx),
        ),
    },
    {
      label: "adl units",
      run: () =>
        hdcQuery<UnitRow>(
          DISTRICT_ADL_UNITS_SQL.sql,
          DISTRICT_ADL_UNITS_SQL.buildParams(ctx),
        ),
    },
    {
      label: "disability units",
      run: () => hdcQuery<UnitRow>(DISTRICT_DISABILITY_UNITS_SQL),
    },
    {
      label: "villages",
      run: () => hdcQuery<VillageRow>(DISTRICT_PP_VILLAGES_SQL),
    },
    {
      label: "unit last service",
      run: () =>
        hdcQuery<UnitRow>(
          DISTRICT_PP_UNIT_LAST_SERVICE_SQL.sql,
          DISTRICT_PP_UNIT_LAST_SERVICE_SQL.buildParams(ctx),
        ),
    },
  ];
  const settled = await settleLimited(
    jobs.map((j) => j.run),
    DB_CONCURRENCY,
  );
  const [countRows, adlRows, disabilityRows, villageRows, lastRows] = settled.map(
    (s, i) => {
      if (s.status === "fulfilled") return s.value;
      logError(jobs[i].label, s.reason);
      return null;
    },
  ) as [
    CountRow[] | null,
    UnitRow[] | null,
    UnitRow[] | null,
    VillageRow[] | null,
    UnitRow[] | null,
  ];
  if (!countRows) throw new Error("vulnerable groups query failed");

  // Exact counts per village unit (server only, never returned as is).
  const counts = new Map<string, Counts>();
  const entry = (vid: string, hospcode: string): Counts | null => {
    const key = villageKey(vid, hospcode);
    const found = counts.get(key);
    if (found) return found;
    const village = toVillage(vid, hospcode);
    if (!village) return null;
    const c: Counts = {
      village,
      residents: 0,
      assessed: 0,
      done: { ADL_HOME: 0, ADL_BED: 0, DISABLED: 0, TOTAL: 0 },
    };
    counts.set(key, c);
    return c;
  };
  for (const r of villageRows ?? []) entry(r.vid, r.hospcode);
  for (const r of countRows) {
    const c = entry(r.vid, r.hospcode);
    if (!c) continue;
    c.residents += num(r.residents);
    c.assessed += num(r.assessed);
    c.done.ADL_HOME += num(r.homebound);
    c.done.ADL_BED += num(r.bedbound);
    c.done.DISABLED += num(r.disabled);
    c.done.TOTAL += num(r.total);
  }
  const all = [...counts.values()].sort((a, b) =>
    a.village.key.localeCompare(b.village.key),
  );

  // Units that sent each source file. An unknown source hides its groups.
  const adlSent = new Set((adlRows ?? []).map((r) => r.hospcode));
  const disabilitySent = new Set((disabilityRows ?? []).map((r) => r.hospcode));
  const failed = new Set<VulnerableCode>();
  if (!adlRows) for (const c of ["ADL_HOME", "ADL_BED", "TOTAL"] as const) failed.add(c);
  if (!disabilityRows) for (const c of ["DISABLED", "TOTAL"] as const) failed.add(c);
  const coverageOf = (
    code: VulnerableCode,
    units: readonly string[],
  ): VulnerableCoverage => {
    if (code === "DISABLED") return unitsCoverage(units, disabilitySent);
    if (code !== "TOTAL") return unitsCoverage(units, adlSent);
    return bothCoverage(
      unitsCoverage(units, adlSent),
      unitsCoverage(units, disabilitySent),
    );
  };
  const tambonUnits = new Map(
    DISTRICT_TAMBONS.map((t) => [t.code, t.units.map((u) => u.hospcode)]),
  );

  // Tambon and district totals, suppressed.
  const sumTambon = (tambon: string, value: (c: Counts) => number) =>
    all
      .filter((c) => c.village.tambon === tambon)
      .reduce((n, c) => n + value(c), 0);
  const baseOf = (code: VulnerableCode) => (c: Counts) =>
    usesAssessed(code) ? c.assessed : c.residents;
  const byTambon = (
    value: (c: Counts) => number,
    base?: (c: Counts) => number,
  ) =>
    DISTRICT_TAMBONS.map((t) => ({
      areaCode: t.code,
      done: sumTambon(t.code, value),
      // Same target as the elderly page (small-cell rule 5).
      ...(base ? { target: sumTambon(t.code, base) } : {}),
    }));
  const suppressed = suppressAreaCounts(
    [
      byTambon((c) => c.done.ADL_HOME, baseOf("ADL_HOME")),
      byTambon((c) => c.done.ADL_BED, baseOf("ADL_BED")),
      byTambon((c) => c.done.DISABLED, baseOf("DISABLED")),
    ],
    byTambon((c) => c.done.TOTAL, baseOf("TOTAL")),
  );
  const doneByCode = {
    ADL_HOME: suppressed.groups[0],
    ADL_BED: suppressed.groups[1],
    DISABLED: suppressed.groups[2],
    TOTAL: suppressed.total,
  } satisfies Record<VulnerableCode, unknown>;
  const residentsByArea = suppressTambonTotals(byTambon((c) => c.residents));

  // Results of residents that only other units sent are still results: the
  // elderly page publishes them, so ADL is "none" only with nobody assessed.
  const areaCoverage = (
    code: VulnerableCode,
    units: readonly string[],
    assessed: number,
  ): VulnerableCoverage => {
    const disability = coverageOf("DISABLED", units);
    if (code === "DISABLED") return disability;
    let adl = coverageOf("ADL_HOME", units);
    if (adl === "none" && assessed > 0) adl = "partial";
    return code === "TOTAL" ? bothCoverage(adl, disability) : adl;
  };

  const areas: VulnerableArea[] = [];
  for (const { code } of VULNERABLE_INDICATORS) {
    if (failed.has(code)) continue;
    const isAdl = usesAssessed(code);
    const addArea = (
      areaCode: string,
      units: readonly string[],
      assessed: number,
      residents: number | null,
      sharedDone: number | null,
    ) => {
      const coverage = areaCoverage(code, units, assessed);
      // ADL: exactly the target and count of the elderly page.
      const target = isAdl ? assessed : residents;
      const done = isAdl || coverage !== "none" ? sharedDone : null;
      areas.push({
        areaCode,
        code,
        coverage,
        target,
        done,
        rate: rateOf(code, coverage, done, target),
      });
    };
    addArea(
      DISTRICT_CODE,
      HDC_UNIT_HOSPCODES,
      all.reduce((n, c) => n + c.assessed, 0),
      residentsByArea.district,
      doneByCode[code].district,
    );
    for (const t of DISTRICT_TAMBONS) {
      addArea(
        t.code,
        tambonUnits.get(t.code) ?? [],
        sumTambon(t.code, (c) => c.assessed),
        residentsByArea.tambons.get(t.code) ?? null,
        doneByCode[code].tambons.get(t.code) ?? null,
      );
    }
  }

  // Village rows: no ADL findings and no total (see suppressVillageCounts).
  const villageRowsOut: VulnerableVillageRow[] = DISTRICT_TAMBONS.flatMap((t) => {
    const rows = all.filter((c) => c.village.tambon === t.code);
    const adlOf = (c: Counts) => coverageOf("ADL_HOME", [c.village.hospcode]);
    const disabilityOf = (c: Counts) => coverageOf("DISABLED", [c.village.hospcode]);
    const residents = suppressVillageCounts(
      rows.map((c) => ({ key: c.village.key, value: c.residents, unavailable: false })),
      residentsByArea.tambons.get(t.code) === null,
    );
    const assessed = suppressVillageCounts(
      rows.map((c) => ({
        key: c.village.key,
        value: c.assessed,
        unavailable: adlOf(c) === "none",
      })),
      failed.has("ADL_HOME"),
    );
    const disabled = suppressVillageCounts(
      rows.map((c) => ({
        key: c.village.key,
        value: c.done.DISABLED,
        base: c.residents,
        unavailable: disabilityOf(c) === "none",
      })),
      failed.has("DISABLED") ||
        coverageOf("DISABLED", tambonUnits.get(t.code) ?? []) === "none" ||
        doneByCode.DISABLED.tambons.get(t.code) === null,
    );
    return rows.map(({ village: { key } }, i) => ({
      key,
      residents: residents.get(key) ?? null,
      assessed: assessed.get(key) ?? null,
      adlCoverage: adlOf(rows[i]),
      disabled: disabled.get(key) ?? null,
      disabledCoverage: disabilityOf(rows[i]),
    }));
  });

  const reporting = (sets: readonly ReadonlySet<string>[]) =>
    HDC_UNIT_HOSPCODES.filter((h) => sets.some((s) => s.has(h)));
  const updates = new Map(
    (disabilityRows ?? []).map((r) => [r.hospcode, hdcDateToIso(r.last_update)]),
  );
  const last = new Map((lastRows ?? []).map((r) => [r.hospcode, hdcDateToIso(r.last_date)]));

  const warnings = [
    "กลุ่มเปราะบางบนหน้านี้มี 3 กลุ่ม คือ ผู้สูงอายุติดบ้าน ผู้สูงอายุติดเตียง และผู้พิการ เป็นนิยามที่ใช้ในระบบนี้ ไม่ได้อ้างอิงนิยามทางการ",
    "“ไม่มีข้อมูล” หมายถึงหน่วยบริการไม่ได้ส่งแฟ้ม ไม่ได้หมายความว่าไม่มีผู้เปราะบาง ส่วน “บางส่วน” หมายถึงมีเพียงบางหน่วยที่ส่ง ตัวเลขจึงต่ำกว่าจริง",
    "จำนวน 1–4 คนถูกปกปิด และปกปิดตัวเลขอื่นเพิ่มเพื่อกันการคำนวณย้อนกลับ ช่อง “ปกปิด” จึงเป็นจำนวนใดก็ได้ รวมถึง 0 หรือตั้งแต่ 5 คนขึ้นไป",
    "รายหมู่ไม่แสดงผู้สูงอายุติดบ้าน ติดเตียง และยอดรวม ส่วนผู้พิการแสดงเฉพาะตำบลที่ไม่มีช่องใดต้องปกปิด ยอดอำเภอคำนวณแยกจากฐานข้อมูลและรวมคนในพื้นที่ที่ปกปิดหรือไม่มีข้อมูล จึงไม่จำเป็นต้องเท่ากับผลรวมของตาราง",
  ];
  if (adlRows && adlSent.size === 0) {
    warnings.unshift("ยังไม่มีหน่วยบริการใดส่งผล ADL ของปีงบประมาณนี้ ลองเลือกปีงบประมาณก่อนหน้า");
  }
  if (!villageRows) {
    warnings.push("ดึงรายชื่อหมู่บ้านไม่สำเร็จ ตารางรายหมู่จึงอาจไม่ครบ");
  }

  const anyFailed = failed.size > 0 || !villageRows || !lastRows;
  // Exactly one cacheLife call per invocation (see cacheLife docs).
  if (anyFailed) {
    cacheLife("minutes");
  } else if (closed) {
    cacheLife("days");
  } else {
    cacheLife("hours");
  }

  return {
    fiscalYear,
    periodStart: range.start,
    periodEnd: range.end,
    dataAsOf,
    closed,
    indicators: VULNERABLE_INDICATORS.map((def) =>
      failed.has(def.code) ? { ...def, error: SOURCE_ERROR } : { ...def },
    ),
    villages: all.map((c) => c.village),
    cells: [],
    villageRows: villageRowsOut,
    areas,
    reportingUnits: {
      ADL_HOME: reporting([adlSent]),
      ADL_BED: reporting([adlSent]),
      DISABLED: reporting([disabilitySent]),
      TOTAL: reporting([adlSent, disabilitySent]),
    },
    disabilityUpdates: reporting([disabilitySent]).map((hospcode) => ({
      hospcode,
      hospName: UNIT_NAME.get(hospcode) ?? hospcode,
      lastDate: updates.get(hospcode) ?? null,
    })),
    unitDataAsOf: lastRows
      ? HDC_UNIT_HOSPCODES.map((hospcode) => ({
          hospcode,
          hospName: UNIT_NAME.get(hospcode) ?? hospcode,
          lastDate: last.get(hospcode) ?? null,
        }))
      : null,
    warnings,
    updatedAt: new Date().toISOString(),
  };
}
