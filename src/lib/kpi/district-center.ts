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
  ELDERLY_COVERAGE_INDICATORS,
  ELDERLY_FINDING_INDICATORS,
} from "@/lib/kpi/district-center-elderly-items";
import type {
  CenterCell,
  CenterFinding,
  CenterIndicatorDef,
  CenterSummary,
} from "@/lib/kpi/district-center-types";
import {
  VACCINE_GOAL_NOTE,
  VACCINE_INDICATORS,
} from "@/lib/kpi/district-center-vaccine-items";
import {
  num,
  settleLimited,
  toVillage,
  UNIT_NAME,
  villageKey,
} from "@/lib/kpi/district-pp";
import type {
  DistrictPpUnitDataAsOf,
  DistrictPpVillage,
} from "@/lib/kpi/district-pp-types";
import { fiscalYearRange, todayIsoDate } from "@/lib/kpi/fiscal-year";
import { suppressTambonTotals } from "@/lib/kpi/small-cell";
import {
  DISTRICT_ELDERLY_SQL,
  DISTRICT_ELDERLY_UNITS_SQL,
} from "@/lib/kpi/sql/district-elderly-hdc";
import {
  DISTRICT_PP_UNIT_LAST_SERVICE_SQL,
  DISTRICT_PP_VILLAGES_SQL,
} from "@/lib/kpi/sql/district-pp-hdc";
import { DISTRICT_VACCINE_SQL } from "@/lib/kpi/sql/district-vaccine-hdc";
import { hdcDateToIso, type HdcScreeningSqlContext } from "@/lib/kpi/sql/hdc-common";

/**
 * District data center: vaccine coverage 0-5 years (checklist item 6) and
 * elderly screening (item 9). HDC 43 files ONLY, per village unit
 * (vid x responsible unit). Rules: docs/kpi/district-center.md.
 *
 * Dates (= /district/pp, P&P Basic): periodStart = countFrom = 1 Oct;
 * dataAsOf = 30 Sep when the year is closed, else today (Asia/Bangkok).
 *
 * Each page has ONE indicator query (all its indicators), so "every
 * indicator failed" = that query failed, and the loader throws. A failed
 * helper query (villages, last service, reporting units) only leaves its
 * part out.
 *
 * Privacy: elderly findings are exact per village in the SQL rows. They
 * are summed per tambon and suppressed (./small-cell) INSIDE the cached
 * function, so no exact count is cached or leaves the server.
 */

export const DISTRICT_CENTER_CACHE_TAG = "kpi:district-center";

/** Max parallel HDC queries of one load (see ./district-pp.ts). */
const DB_CONCURRENCY = 2;

const UNIT_COUNT = HDC_UNIT_HOSPCODES.length;

/** A domain sent by at most this share of the units gets a page warning. */
const FEW_UNITS_SHARE = 2 / 3;

interface LoadArgs {
  fiscalYear: number;
  closed: boolean;
  dataAsOf: string;
}

function loadArgs(fiscalYear: number): LoadArgs {
  const today = todayIsoDate();
  const { end } = fiscalYearRange(fiscalYear);
  const closed = today > end;
  return { fiscalYear, closed, dataAsOf: closed ? end : today };
}

/**
 * Rendering contract of both functions (same as getDistrictPpSummary):
 * `await io()` first; render the caller inside <Suspense>. Cached per
 * (fiscalYear, closed, dataAsOf): "days" once the year has ended, "hours"
 * for the running year, "minutes" when a helper query failed. Invalidate
 * with revalidateTag(DISTRICT_CENTER_CACHE_TAG). Throws when the
 * indicator query fails.
 */
export async function getVaccineCoverage(
  fiscalYear: number,
): Promise<CenterSummary> {
  await io();
  const a = loadArgs(fiscalYear);
  return loadVaccineCoverage(a.fiscalYear, a.closed, a.dataAsOf);
}

export async function getElderlyScreening(
  fiscalYear: number,
): Promise<CenterSummary> {
  await io();
  const a = loadArgs(fiscalYear);
  return loadElderlyScreening(a.fiscalYear, a.closed, a.dataAsOf);
}

// --- shared -------------------------------------------------------------------

/** + numeric columns (decimal strings from SUM), read with num(). */
interface WideRow extends RowDataPacket {
  vid: string;
  hospcode: string;
}

interface VillageRow extends RowDataPacket {
  vid: string;
  hospcode: string;
}

interface LastServiceRow extends RowDataPacket {
  hospcode: string;
  last_date: string | null;
}

interface DomainUnitsRow extends RowDataPacket {
  domain: string;
  units: number | string;
}

function logError(part: string, err: unknown): void {
  const name = err instanceof Error ? err.name : "UnknownError";
  const driverCode = err instanceof HisQueryError ? (err.code ?? "") : "";
  console.error(
    `[kpi/district-center] ${part} failed: ${name}${driverCode ? ` (${driverCode})` : ""}`,
  );
}

function sqlContext(fiscalYear: number, dataAsOf: string): HdcScreeningSqlContext {
  const { start } = fiscalYearRange(fiscalYear);
  return { periodStart: start, countFrom: start, dataAsOf };
}

interface Query<T extends RowDataPacket> {
  label: string;
  run: () => Promise<T[]>;
}

/** Page frame: indicator rows + villages + last service (+ optional helper). */
async function loadFrame<H extends RowDataPacket>(
  ctx: HdcScreeningSqlContext,
  main: Query<WideRow>,
  helper?: Query<H>,
) {
  const tasks: Query<RowDataPacket>[] = [
    main,
    {
      label: "villages",
      run: () => hdcQuery<VillageRow>(DISTRICT_PP_VILLAGES_SQL),
    },
    {
      label: "unit last service",
      run: () =>
        hdcQuery<LastServiceRow>(
          DISTRICT_PP_UNIT_LAST_SERVICE_SQL.sql,
          DISTRICT_PP_UNIT_LAST_SERVICE_SQL.buildParams(ctx),
        ),
    },
    ...(helper ? [helper] : []),
  ];
  const settled = await settleLimited(
    tasks.map((t) => t.run),
    DB_CONCURRENCY,
  );
  const [rows, villageRows, lastRows, helperRows] = settled.map((s, i) => {
    if (s.status === "fulfilled") return s.value;
    logError(tasks[i].label, s.reason);
    return null;
  });
  if (!rows) throw new Error(`district center ${main.label} query failed`);

  return {
    rows: rows as WideRow[],
    villages: buildVillages(
      (villageRows as VillageRow[] | null) ?? [],
      rows as WideRow[],
    ),
    unitDataAsOf: buildUnitDataAsOf(lastRows as LastServiceRow[] | null),
    helperRows: (helperRows ?? null) as H[] | null,
    helperFailed:
      villageRows === null ||
      lastRows === null ||
      (helper !== undefined && !helperRows),
  };
}

/** VILLAGE file + any key found only in the indicator rows, sorted. */
function buildVillages(
  villageRows: readonly VillageRow[],
  rows: readonly WideRow[],
): DistrictPpVillage[] {
  const map = new Map<string, DistrictPpVillage>();
  for (const r of [...villageRows, ...rows]) {
    const key = villageKey(r.vid, r.hospcode);
    if (map.has(key)) continue;
    const village = toVillage(r.vid, r.hospcode);
    if (village) map.set(key, village);
  }
  return [...map.values()].sort(
    (a, b) => a.vid.localeCompare(b.vid) || a.hospcode.localeCompare(b.hospcode),
  );
}

function buildUnitDataAsOf(
  rows: readonly LastServiceRow[] | null,
): DistrictPpUnitDataAsOf[] | null {
  if (!rows) return null;
  const last = new Map(
    rows.map((r) => [r.hospcode, hdcDateToIso(r.last_date)]),
  );
  return HDC_UNIT_HOSPCODES.map((hospcode) => ({
    hospcode,
    hospName: UNIT_NAME.get(hospcode) ?? hospcode,
    lastDate: last.get(hospcode) ?? null,
  }));
}

/** Warning when some units have sent no visit of the year yet. */
function missingUnitsWarning(
  fiscalYear: number,
  units: readonly DistrictPpUnitDataAsOf[] | null,
): string[] {
  const sent = units?.filter((u) => u.lastDate !== null).length;
  if (sent === undefined || sent === UNIT_COUNT) return [];
  return [
    `ปีงบ ${fiscalYear} มีหน่วยที่ส่งข้อมูลบริการเข้า HDC แล้ว ${sent} จาก ${UNIT_COUNT} หน่วย ตัวเลขของปีงบนี้จึงยังไม่ครบ`,
  ];
}

/** Sums cells by (key, code), drops 0/0 and keys without a village. */
function cellCollector(villages: readonly DistrictPpVillage[]) {
  const keys = new Set(villages.map((v) => v.key));
  const map = new Map<string, CenterCell>();
  return {
    add(key: string, code: string, target: number, done: number) {
      if (!keys.has(key) || (target === 0 && done === 0)) return;
      const id = `${key}|${code}`;
      const cell = map.get(id);
      if (cell) {
        cell.target += target;
        cell.done += done;
      } else {
        map.set(id, { key, code, target, done });
      }
    },
    cells: () => [...map.values()],
  };
}

/** Exactly one cacheLife call per invocation (see the cacheLife docs). */
function setCacheLife(closed: boolean, helperFailed: boolean): void {
  if (helperFailed) cacheLife("minutes");
  else if (closed) cacheLife("days");
  else cacheLife("hours");
}

const percentText = (part: number, whole: number) =>
  `${Math.round((part / whole) * 100)}%`;

// --- item 6: vaccines -----------------------------------------------------------

async function loadVaccineCoverage(
  fiscalYear: number,
  closed: boolean,
  dataAsOf: string,
): Promise<CenterSummary> {
  "use cache";
  cacheTag(DISTRICT_CENTER_CACHE_TAG);

  const range = fiscalYearRange(fiscalYear);
  const ctx = sqlContext(fiscalYear, dataAsOf);
  const frame = await loadFrame(ctx, {
    label: "vaccine",
    run: () =>
      hdcQuery<WideRow>(
        DISTRICT_VACCINE_SQL.sql,
        DISTRICT_VACCINE_SQL.buildParams(ctx),
      ),
  });

  const collector = cellCollector(frame.villages);
  const indicators: CenterIndicatorDef[] = [];
  /** Indicators with children due before the HDC data start. */
  const affected: { label: string; recent: number; target: number }[] = [];

  for (const { years, column, ...def } of VACCINE_INDICATORS) {
    let target = 0;
    let recent = 0;
    for (const r of frame.rows) {
      if (num(r.years) !== years) continue;
      target += num(r.target);
      recent += num(r[`${column}_recent`]);
      collector.add(
        villageKey(r.vid, r.hospcode),
        def.code,
        num(r.target),
        num(r[column]),
      );
    }
    if (recent < target) {
      affected.push({ label: `${def.name} (${def.group})`, recent, target });
      indicators.push({
        ...def,
        caveat: `นับได้ต่ำกว่าจริง: HDC มีประวัติวัคซีนก่อน 1 ต.ค. 2568 ไม่ครบ เด็กที่ถึงกำหนด${column === "complete" ? "วัคซีนตัวแรกของกลุ่ม" : "ฉีด"}ตั้งแต่วันนั้นมี ${recent.toLocaleString("th-TH")} จาก ${target.toLocaleString("th-TH")} คน (${percentText(recent, target)})`,
      });
    } else {
      indicators.push(def);
    }
  }

  const warnings: string[] = [];
  if (affected.length > 0) {
    warnings.push(
      `ตัวเลข ${affected.length} จาก ${VACCINE_INDICATORS.length} ตัวชี้วัดต่ำกว่าความจริง เพราะแฟ้ม EPI ใน HDC มีประวัติการฉีดก่อน 1 ต.ค. 2568 ไม่ครบ เด็กที่แสดงว่า "ยังไม่ได้" อาจฉีดแล้วแต่ไม่มีประวัติใน HDC ต้องตรวจสมุดวัคซีนหรือทะเบียนของหน่วยก่อนติดตาม ตัวเลขนี้ไม่มีการปรับหรือประมาณเพิ่ม และห้ามใช้ตัดสินผลงาน`,
    );
    const least = affected
      .filter((a) => a.recent > 0)
      .sort((a, b) => b.recent / b.target - a.recent / a.target)
      .slice(0, 3);
    if (least.length > 0) {
      warnings.push(
        `ในกลุ่มที่ถูกกระทบ รายการที่กระทบน้อยที่สุดคือ ${least
          .map((a) => `${a.label} ${percentText(a.recent, a.target)}`)
          .join(", ")} (ร้อยละของเด็กที่ถึงกำหนดฉีดตั้งแต่ 1 ต.ค. 2568) รายการที่กระทบน้อยเรียงไว้ก่อน`,
      );
    }
  }
  warnings.push(
    ...missingUnitsWarning(fiscalYear, frame.unitDataAsOf),
    VACCINE_GOAL_NOTE,
  );

  setCacheLife(closed, frame.helperFailed);
  return {
    fiscalYear,
    periodStart: range.start,
    periodEnd: range.end,
    dataAsOf,
    closed,
    indicators,
    villages: frame.villages,
    cells: collector.cells(),
    unitDataAsOf: frame.unitDataAsOf,
    warnings,
    updatedAt: new Date().toISOString(),
  };
}

// --- item 9: elderly ------------------------------------------------------------

const SUPPRESSION_NOTE =
  "ผลที่พบแสดงเฉพาะระดับอำเภอและตำบล ไม่แสดงจำนวนที่น้อยกว่า 5 คน และซ่อนบางช่องเพิ่มเพื่อไม่ให้คำนวณย้อนกลับได้ ช่องที่ซ่อนจึงอาจเป็น 0 หรือตั้งแต่ 5 คนขึ้นไปก็ได้";

const LOW_FINDINGS_NOTE =
  "ผลผิดปกติต่ำกว่าที่น่าจะเป็น (ตรวจปีงบ 2569): หลายหน่วยส่งเกือบเฉพาะรหัส \"ปกติ\" โดยเฉพาะเรื่องหกล้มและความจำ ควรตรวจวิธีลงรหัสของหน่วย และห้ามใช้เป็นความชุก";

/** Suppressed district + tambon rows; exact counts stay in this function. */
function buildElderlyFindings(rows: readonly WideRow[]): CenterFinding[] {
  return ELDERLY_FINDING_INDICATORS.flatMap(({ code, domain }) => {
    const assessedColumn = `${domain.toLowerCase()}_n`;
    const foundColumn = code.toLowerCase();
    const totals = DISTRICT_TAMBONS.map((t) => {
      let target = 0;
      let done = 0;
      for (const r of rows) {
        if (r.vid.slice(0, 6) !== t.code) continue;
        target += num(r[assessedColumn]);
        done += num(r[foundColumn]);
      }
      return { areaCode: t.code, target, done };
    });
    const { tambons, district } = suppressTambonTotals(totals);
    return [
      {
        code,
        scope: "district",
        areaCode: DISTRICT_CODE,
        target: totals.reduce((sum, t) => sum + t.target, 0),
        done: district,
      },
      ...totals.map(
        (t): CenterFinding => ({
          code,
          scope: "tambon",
          areaCode: t.areaCode,
          target: t.target,
          done: tambons.get(t.areaCode) ?? null,
        }),
      ),
    ];
  });
}

async function loadElderlyScreening(
  fiscalYear: number,
  closed: boolean,
  dataAsOf: string,
): Promise<CenterSummary> {
  "use cache";
  cacheTag(DISTRICT_CENTER_CACHE_TAG);

  const range = fiscalYearRange(fiscalYear);
  const ctx = sqlContext(fiscalYear, dataAsOf);
  const frame = await loadFrame<DomainUnitsRow>(
    ctx,
    {
      label: "elderly",
      run: () =>
        hdcQuery<WideRow>(
          DISTRICT_ELDERLY_SQL.sql,
          DISTRICT_ELDERLY_SQL.buildParams(ctx),
        ),
    },
    {
      label: "elderly reporting units",
      run: () =>
        hdcQuery<DomainUnitsRow>(
          DISTRICT_ELDERLY_UNITS_SQL.sql,
          DISTRICT_ELDERLY_UNITS_SQL.buildParams(ctx),
        ),
    },
  );

  const collector = cellCollector(frame.villages);
  for (const r of frame.rows) {
    for (const { code } of ELDERLY_COVERAGE_INDICATORS) {
      collector.add(
        villageKey(r.vid, r.hospcode),
        code,
        num(r.target),
        num(r[code.toLowerCase()]),
      );
    }
  }

  // Domain -> units that send it; null when the query failed.
  const domainUnits = frame.helperRows
    ? new Map(frame.helperRows.map((r) => [r.domain, num(r.units)]))
    : null;
  const unitsCaveat = (domain: string): string | null => {
    if (!domainUnits) return "ตรวจจำนวนหน่วยที่ส่งรหัสด้านนี้ไม่สำเร็จ";
    const units = domainUnits.get(domain) ?? 0;
    return units < UNIT_COUNT
      ? `ปีงบนี้มีหน่วยที่ส่งรหัสด้านนี้ ${units} จาก ${UNIT_COUNT} หน่วย (นับหน่วยที่ส่งอย่างน้อย 10 รายการ)`
      : null;
  };
  const joinCaveats = (...parts: (string | null)[]): string | null =>
    parts.filter((p) => p !== null).join(" · ") || null;

  const indicators: CenterIndicatorDef[] = [
    ...ELDERLY_COVERAGE_INDICATORS.map((def) => ({
      ...def,
      caveat: joinCaveats(def.caveat, unitsCaveat(def.code)),
    })),
    ...ELDERLY_FINDING_INDICATORS.map(({ domain, ...def }) => ({
      ...def,
      caveat: joinCaveats(def.caveat, unitsCaveat(domain)),
    })),
  ];

  const warnings = missingUnitsWarning(fiscalYear, frame.unitDataAsOf);
  if (domainUnits) {
    const few = ELDERLY_COVERAGE_INDICATORS.map((def) => ({
      name: def.name,
      units: domainUnits.get(def.code) ?? 0,
    })).filter((d) => d.units <= UNIT_COUNT * FEW_UNITS_SHARE);
    if (few.length === ELDERLY_COVERAGE_INDICATORS.length) {
      warnings.push(
        "ปีงบนี้มีหน่วยที่ส่งรหัสคัดกรองผู้สูงอายุน้อยทุกด้าน ร้อยละที่ต่ำอาจเกิดจากยังไม่ได้ส่งข้อมูล",
      );
    } else if (few.length > 0) {
      warnings.push(
        `ด้านที่มีหน่วยส่งรหัสน้อย: ${few
          .map((d) => `${d.name} (${d.units} จาก ${UNIT_COUNT} หน่วย)`)
          .join(", ")} ร้อยละที่ต่ำอาจเกิดจากหน่วยไม่ได้ส่งรหัส ไม่ใช่ไม่ได้คัดกรอง`,
      );
    }
  }
  warnings.push(LOW_FINDINGS_NOTE, SUPPRESSION_NOTE);

  setCacheLife(closed, frame.helperFailed);
  return {
    fiscalYear,
    periodStart: range.start,
    periodEnd: range.end,
    dataAsOf,
    closed,
    indicators,
    villages: frame.villages,
    cells: collector.cells(),
    findings: buildElderlyFindings(frame.rows),
    unitDataAsOf: frame.unitDataAsOf,
    warnings,
    updatedAt: new Date().toISOString(),
  };
}
