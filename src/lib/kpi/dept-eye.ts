import "server-only";

import type { RowDataPacket } from "mysql2";
import { cacheLife, cacheTag, io } from "next/cache";

import { query } from "@/lib/db/his";
import type {
  EyeBucket,
  EyeCounts,
  EyeDxRow,
  EyeFinance,
  EyeFinanceBucket,
  EyePeriod,
  EyeWardMoney,
  EyeWardType,
} from "@/lib/kpi/dept-eye-types";
import { daysInMonth, fiscalYearOf, fiscalYearRange, todayIsoDate } from "@/lib/kpi/fiscal-year";
import { type Num, num } from "@/lib/kpi/ppfs-common";
import { isSmallCell, suppressSeries } from "@/lib/kpi/small-cell";
import {
  EYE_DAYS_SQL,
  EYE_DX_SQL,
  EYE_DX_TREND_SQL,
  EYE_OPD_REVENUE_SQL,
  EYE_OPS_SQL,
  EYE_WARD_REVENUE_SQL,
  EYE_WARD_SQL,
  eyeParams,
} from "@/lib/kpi/sql/dept-eye-hosxp";

/**
 * Eye clinic dashboard (/dept/eye), HOSxP only, aggregates only.
 *  - getEyeCounts: visits, people, operations, diagnoses (public; every
 *    count is small-cell suppressed HERE, exact counts never leave the
 *    server).
 *  - getEyeFinance: monthly charges (login only; the page calls it only
 *    for an approved session).
 * Definitions: docs/kpi/dept-eye.md. SQL: ./sql/dept-eye-hosxp.ts.
 */

export const DEPT_EYE_CACHE_TAG = "kpi:dept-eye";

/** First fiscal year offered. */
export const EYE_MIN_FISCAL_YEAR = 2568;

// --- period -------------------------------------------------------------------

export type EyePeriodResult = { ok: true; period: EyePeriod } | { ok: false; error: string };

type Param = string | string[] | undefined;

/**
 * `?fy=` (default: current fiscal year) and `?m=YYYY-MM` (a month of that
 * year, not in the future; "all" = the whole year; default: the current
 * month for the running year, else the whole year).
 */
export function resolveEyePeriod(fyRaw: Param, mRaw: Param, today = todayIsoDate()): EyePeriodResult {
  const maxYear = fiscalYearOf(today);
  let fiscalYear = maxYear;
  if (fyRaw !== undefined) {
    if (typeof fyRaw !== "string" || !/^\d{4}$/.test(fyRaw)) {
      return { ok: false, error: "รูปแบบปีงบประมาณไม่ถูกต้อง (ตัวอย่าง: ?fy=2570)" };
    }
    fiscalYear = Number(fyRaw);
    if (fiscalYear < EYE_MIN_FISCAL_YEAR || fiscalYear > maxYear) {
      return { ok: false, error: `ปีงบประมาณต้องอยู่ในช่วง ${EYE_MIN_FISCAL_YEAR} ถึง ${maxYear}` };
    }
  }
  const range = fiscalYearRange(fiscalYear);
  const thisMonth = today.slice(0, 7);
  let month: string | null;
  if (mRaw === undefined) {
    month = fiscalYear === maxYear ? thisMonth : null;
  } else if (mRaw === "all") {
    month = null;
  } else if (typeof mRaw === "string" && range.months.includes(mRaw) && mRaw <= thisMonth) {
    month = mRaw;
  } else {
    return { ok: false, error: "เดือนไม่ถูกต้อง (ต้องอยู่ในปีงบประมาณที่เลือกและไม่เกินเดือนปัจจุบัน)" };
  }
  const start = month ? `${month}-01` : range.start;
  const last = month ? `${month}-${String(daysInMonth(month)).padStart(2, "0")}` : range.end;
  const closed = today > last;
  return {
    ok: true,
    period: { fiscalYear, month, start, end: closed ? last : today, closed },
  };
}

/** Bucket keys of a period: its days (month) or its months up to `end` (year). */
function bucketKeys(p: EyePeriod): string[] {
  if (p.month) {
    const lastDay = Number(p.end.slice(8, 10));
    return Array.from({ length: lastDay }, (_, i) => `${p.month}-${String(i + 1).padStart(2, "0")}`);
  }
  return fiscalYearRange(p.fiscalYear).months.filter((m) => m <= p.end.slice(0, 7));
}

// --- rows -----------------------------------------------------------------------

interface DayRow extends RowDataPacket {
  d: string | null;
  visits: Num;
  persons: Num;
}

interface OpsRow extends RowDataPacket {
  d: string | null;
  pterygium: Num;
  cataract: Num;
}

interface WardRow extends RowDataPacket {
  admissions: Num;
  without_code: Num;
}

interface DxRowDb extends RowDataPacket {
  icd10: string;
  visits: Num;
  pdx_visits: Num;
  persons: Num;
  name_en: string | null;
  name_th: string | null;
}

interface TrendRow extends RowDataPacket {
  d: string;
  code: string;
  visits: Num;
}

interface OpdRevenueRow extends RowDataPacket {
  ym: string;
  visits: Num;
  baht: Num;
}

interface WardRevenueRow extends RowDataPacket {
  d: string;
  cat: string;
  ans: Num;
  baht: Num;
  procedure_baht: Num;
  device_baht: Num;
  drug_baht: Num;
  room_baht: Num;
}

const hideSmall = (n: number): number | null => (isSmallCell(n) ? null : n);
const round2 = (x: number) => Math.round(x * 100) / 100;

// --- counts (public) -------------------------------------------------------------

/**
 * Rendering contract as getStandardClinicSummary: `await io()` first,
 * render the caller inside <Suspense>; cached per (start, end) ("hours"
 * running period, "days" closed). A failure throws (nothing cached).
 */
export async function getEyeCounts(period: EyePeriod): Promise<EyeCounts> {
  await io();
  return loadEyeCounts(period);
}

async function loadEyeCounts(period: EyePeriod): Promise<EyeCounts> {
  "use cache";
  cacheTag(DEPT_EYE_CACHE_TAG);

  const params = eyeParams(period.start, period.end);
  const [dayRows, opsRows, wardRows, dxRows, trendRows] = await Promise.all([
    query<DayRow>(EYE_DAYS_SQL, params),
    query<OpsRow>(EYE_OPS_SQL, params),
    query<WardRow>(EYE_WARD_SQL, params),
    query<DxRowDb>(EYE_DX_SQL, params),
    query<TrendRow>(EYE_DX_TREND_SQL, params),
  ]);

  const granularity = period.month ? "day" : "month";
  const keyOf = (d: string) => (granularity === "day" ? d : d.slice(0, 7));
  const keys = bucketKeys(period);
  const index = new Map(keys.map((k, i) => [k, i]));
  const visits = keys.map(() => 0);
  const pterygium = keys.map(() => 0);
  const cataract = keys.map(() => 0);

  let persons = 0;
  let clinicDays = 0;
  for (const r of dayRows) {
    if (r.d === null) {
      persons = num(r.persons); // WITH ROLLUP row
      continue;
    }
    const i = index.get(keyOf(r.d));
    if (i === undefined) continue;
    visits[i] += num(r.visits);
    if (num(r.visits) > 0) clinicDays += 1;
  }
  for (const r of opsRows) {
    if (r.d === null) continue;
    const i = index.get(keyOf(r.d));
    if (i === undefined) continue;
    pterygium[i] += num(r.pterygium);
    cataract[i] += num(r.cataract);
  }

  const sVisits = suppressSeries(visits);
  const sPterygium = suppressSeries(pterygium);
  const sCataract = suppressSeries(cataract);
  const buckets: EyeBucket[] = keys.map((key, i) => ({
    key,
    visits: sVisits.values[i],
    pterygium: sPterygium.values[i],
    cataract: sCataract.values[i],
  }));

  // Eye ward: admissions and those without an operation code.
  const admissions = num(wardRows[0]?.admissions);
  const withoutCode = num(wardRows[0]?.without_code);

  // Diagnoses: hide 1-4, and the principal count when the secondary-only
  // difference (visits - pdx) would be 1-4.
  const dx: EyeDxRow[] = dxRows.map((r) => {
    const v = num(r.visits);
    const p = num(r.pdx_visits);
    return {
      code: r.icd10,
      nameTh: r.name_th ?? "",
      nameEn: r.name_en ?? "",
      visits: hideSmall(v),
      pdxVisits: isSmallCell(p) || isSmallCell(v - p) ? null : p,
      persons: hideSmall(num(r.persons)),
    };
  });

  // Trend of the top principal diagnoses, per bucket, suppressed per code.
  const trendCodes: string[] = [];
  const perCode = new Map<string, number[]>();
  for (const r of trendRows) {
    let series = perCode.get(r.code);
    if (!series) {
      series = keys.map(() => 0);
      perCode.set(r.code, series);
      trendCodes.push(r.code);
    }
    const i = index.get(keyOf(r.d));
    if (i !== undefined) series[i] += num(r.visits);
  }
  trendCodes.sort((a, b) => {
    const sum = (c: string) => perCode.get(c)!.reduce((x, y) => x + y, 0);
    return sum(b) - sum(a) || (a < b ? -1 : 1);
  });
  const suppressedTrend = trendCodes.map((c) => suppressSeries(perCode.get(c)!).values);
  const dxName = new Map(dxRows.map((r) => [r.icd10, r.name_th || r.name_en || ""]));

  // Exactly one cacheLife call per invocation.
  if (period.closed) {
    cacheLife("days");
  } else {
    cacheLife("hours");
  }

  return {
    period,
    granularity,
    visits: sVisits.total,
    persons: hideSmall(persons),
    clinicDays,
    pterygium: sPterygium.total,
    cataract: sCataract.total,
    wardAdmissions: hideSmall(admissions),
    wardWithoutCode:
      isSmallCell(withoutCode) || isSmallCell(admissions - withoutCode) ? null : withoutCode,
    buckets,
    dx,
    dxTrend: {
      codes: trendCodes.map((code) => ({ code, name: dxName.get(code) ?? "" })),
      rows: keys.map((key, i) => ({ key, values: suppressedTrend.map((s) => s[i]) })),
    },
    updatedAt: new Date().toISOString(),
  };
}

// --- finance (login only) -----------------------------------------------------------

const WARD_TYPE: Record<string, EyeWardType> = { C: "CATARACT", P: "PTERYGIUM", O: "OTHER" };
const WARD_TYPES: readonly EyeWardType[] = ["CATARACT", "PTERYGIUM", "OTHER"];

const emptyWard = (): EyeWardMoney => ({
  admissions: 0,
  baht: 0,
  procedureBaht: 0,
  deviceBaht: 0,
  drugBaht: 0,
  roomBaht: 0,
  otherBaht: 0,
});

const emptyBucket = (key: string): EyeFinanceBucket => ({
  key,
  opdVisits: 0,
  opdBaht: 0,
  ward: { CATARACT: emptyWard(), PTERYGIUM: emptyWard(), OTHER: emptyWard() },
  revenueBaht: 0,
});

function addWard(w: EyeWardMoney, r: WardRevenueRow): void {
  w.admissions += num(r.ans);
  w.baht += num(r.baht);
  w.procedureBaht += num(r.procedure_baht);
  w.deviceBaht += num(r.device_baht);
  w.drugBaht += num(r.drug_baht);
  w.roomBaht += num(r.room_baht);
}

function finishBucket(b: EyeFinanceBucket): EyeFinanceBucket {
  let revenue = b.opdBaht;
  for (const t of WARD_TYPES) {
    const w = b.ward[t];
    w.otherBaht = round2(
      Math.max(0, w.baht - w.procedureBaht - w.deviceBaht - w.drugBaht - w.roomBaht),
    );
    w.baht = round2(w.baht);
    w.procedureBaht = round2(w.procedureBaht);
    w.deviceBaht = round2(w.deviceBaht);
    w.drugBaht = round2(w.drugBaht);
    w.roomBaht = round2(w.roomBaht);
    revenue += w.baht;
  }
  b.opdBaht = round2(b.opdBaht);
  b.revenueBaht = round2(revenue);
  return b;
}

/** Monthly / daily charges of a fiscal year; same contract as getEyeCounts. */
export async function getEyeFinance(fiscalYear: number): Promise<EyeFinance> {
  await io();
  const closed = todayIsoDate() > fiscalYearRange(fiscalYear).end;
  return loadEyeFinance(fiscalYear, closed);
}

async function loadEyeFinance(fiscalYear: number, closed: boolean): Promise<EyeFinance> {
  "use cache";
  cacheTag(DEPT_EYE_CACHE_TAG);

  const range = fiscalYearRange(fiscalYear);
  const params = eyeParams(range.start, range.end);
  const [opdRows, wardRows] = await Promise.all([
    query<OpdRevenueRow>(EYE_OPD_REVENUE_SQL, params),
    query<WardRevenueRow>(EYE_WARD_REVENUE_SQL, params),
  ]);

  const months = new Map(range.months.map((m) => [m, emptyBucket(m)]));
  const days = new Map<string, EyeFinanceBucket>();
  for (const r of opdRows) {
    const b = months.get(r.ym);
    if (!b) continue;
    b.opdVisits += num(r.visits);
    b.opdBaht += num(r.baht);
  }
  for (const r of wardRows) {
    const type = WARD_TYPE[r.cat] ?? "OTHER";
    const m = months.get(r.d.slice(0, 7));
    if (m) addWard(m.ward[type], r);
    let d = days.get(r.d);
    if (!d) {
      d = emptyBucket(r.d);
      days.set(r.d, d);
    }
    addWard(d.ward[type], r);
  }

  if (closed) {
    cacheLife("days");
  } else {
    cacheLife("hours");
  }

  return {
    fiscalYear,
    months: [...months.values()].map(finishBucket),
    days: [...days.values()].sort((a, b) => (a.key < b.key ? -1 : 1)).map(finishBucket),
    updatedAt: new Date().toISOString(),
  };
}
