import "server-only";

import type { RowDataPacket } from "mysql2";
import { cacheLife, cacheTag, io } from "next/cache";

import { query } from "@/lib/db/his";
import type {
  EyeBucket,
  EyeCounts,
  EyeDailyOps,
  EyeDxRow,
  EyeFinance,
  EyeFinanceBucket,
  EyeOpsBucket,
  EyePeriod,
  EyeWardMoney,
  EyeWardType,
} from "@/lib/kpi/dept-eye-types";
import { daysInMonth, fiscalYearOf, fiscalYearRange, todayIsoDate } from "@/lib/kpi/fiscal-year";
import { type Num, num } from "@/lib/kpi/ppfs-common";
import { isSmallCell, suppressHierarchy, type SuppressedHierarchy } from "@/lib/kpi/small-cell";
import {
  EYE_DAYS_SQL,
  EYE_DX_DAYS_SQL,
  EYE_OPD_REVENUE_SQL,
  EYE_OPS_SQL,
  EYE_PERSONS_SQL,
  EYE_WARD_REVENUE_SQL,
  EYE_WARD_CODING_SQL,
  TOP_DX,
  TREND_DX,
  eyeDxNamesSql,
  eyeParams,
} from "@/lib/kpi/sql/dept-eye-hosxp";

/**
 * Eye clinic dashboard (/dept/eye), HOSxP only, aggregates only.
 *  - getEyeCounts: visits, people, operations, diagnoses (public; every
 *    count is small-cell suppressed HERE, exact counts never leave the
 *    server). Operations per DAY are not public: the model keeps only
 *    the (suppressed) month and year totals of the operations.
 *  - getEyeDailyOps: operations per day of a month, exact (login only;
 *    the page / export call it only for an approved session).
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

// --- rows -----------------------------------------------------------------------

interface DayRow extends RowDataPacket {
  d: string;
  visits: Num;
}

interface PersonsRow extends RowDataPacket {
  ym: string | null;
  persons: Num;
}

interface OpsRow extends RowDataPacket {
  d: string;
  pterygium: Num;
  cataract: Num;
}

interface DxDayRow extends RowDataPacket {
  d: string;
  code: string;
  visits: Num;
}

interface DxNameRow extends RowDataPacket {
  code: string;
  name_en: string | null;
  name_th: string | null;
}

interface WardCodingRow extends RowDataPacket {
  ym: string;
  admissions: Num;
  without_code: Num;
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

const round2 = (x: number) => Math.round(x * 100) / 100;

// --- fiscal-year model of the public counts ------------------------------------------

/**
 * Every public count of a fiscal year, suppressed ONCE (suppressHierarchy:
 * days -> months -> year) so that the month view and the year view, and
 * the tables of one view, publish the same decision for every cell.
 * Holds no exact count: built and suppressed inside the cached function.
 */
interface EyeFyModel {
  fiscalYear: number;
  /** Twelve months Oct–Sep; months after `end` have no days. */
  months: string[];
  /** Days published per month (whole month, up to `end`, 0 after). */
  daysPerMonth: number[];
  visits: SuppressedHierarchy;
  /**
   * Operations: month and year totals only. Suppressed with the day level
   * (suppressHierarchy, as when the days were public) so the published
   * totals stay exactly what was published before; the day leaves are
   * dropped here and never cached in the public model.
   */
  pterygium: SuppressedTotals;
  cataract: SuppressedTotals;
  persons: { groups: (number | null)[]; total: number | null };
  clinicDays: { groups: number[]; total: number };
  dx: {
    codes: { code: string; nameTh: string; nameEn: string }[];
    /** Aligned with `codes`. */
    series: SuppressedHierarchy[];
    /** Codes listed per month / for the year (exact rank, TOP_DX). */
    topByMonth: string[][];
    topYear: string[];
  };
}

type SuppressedTotals = Pick<SuppressedHierarchy, "groups" | "total">;

/** Drop the leaves (operations per day are login only). */
const totalsOnly = ({ groups, total }: SuppressedHierarchy): SuppressedTotals => ({ groups, total });

const byExactRank = (counts: Map<string, number>): string[] =>
  [...counts]
    .filter(([, n]) => n > 0)
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))
    .slice(0, TOP_DX)
    .map(([code]) => code);

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

async function loadEyeFy(fiscalYear: number, end: string, closed: boolean): Promise<EyeFyModel> {
  "use cache";
  cacheTag(DEPT_EYE_CACHE_TAG);

  const range = fiscalYearRange(fiscalYear);
  const params = eyeParams(range.start, end);
  const [dayRows, personRows, opsRows, dxRows] = await Promise.all([
    query<DayRow>(EYE_DAYS_SQL, params),
    query<PersonsRow>(EYE_PERSONS_SQL, params),
    query<OpsRow>(EYE_OPS_SQL, params),
    query<DxDayRow>(EYE_DX_DAYS_SQL, params),
  ]);

  const endMonth = end.slice(0, 7);
  const daysPerMonth = range.months.map((m) =>
    m < endMonth ? daysInMonth(m) : m === endMonth ? Number(end.slice(8, 10)) : 0,
  );
  const monthIndex = new Map(range.months.map((m, i) => [m, i]));
  const zeros = () => daysPerMonth.map((n) => Array.from({ length: n }, () => 0));
  /** [month index, day index] of "YYYY-MM-DD", or null outside the period. */
  const cell = (d: string): [number, number] | null => {
    const g = monthIndex.get(d.slice(0, 7));
    const i = Number(d.slice(8, 10)) - 1;
    return g === undefined || i < 0 || i >= daysPerMonth[g] ? null : [g, i];
  };

  // exact leaves (never returned)
  const visits = zeros();
  const pterygium = zeros();
  const cataract = zeros();
  for (const r of dayRows) {
    const c = cell(r.d);
    if (c) visits[c[0]][c[1]] += num(r.visits);
  }
  for (const r of opsRows) {
    const c = cell(r.d);
    if (!c) continue;
    pterygium[c[0]][c[1]] += num(r.pterygium);
    cataract[c[0]][c[1]] += num(r.cataract);
  }
  const perCode = new Map<string, number[][]>();
  for (const r of dxRows) {
    const c = cell(r.d);
    if (!c) continue;
    let leaves = perCode.get(r.code);
    if (!leaves) {
      leaves = zeros();
      perCode.set(r.code, leaves);
    }
    leaves[c[0]][c[1]] += num(r.visits);
  }

  const sVisits = suppressHierarchy(visits);
  const sPterygium = totalsOnly(suppressHierarchy(pterygium));
  const sCataract = totalsOnly(suppressHierarchy(cataract));

  // people: not additive, published per month and for the year only;
  // hidden when 1-4 or when the visits of that period are hidden (people
  // often equal visits, which would reveal the hidden visit count)
  const exactPersons = new Map(personRows.map((r) => [r.ym, num(r.persons)]));
  const persons = {
    groups: range.months.map((m, g) => {
      const n = exactPersons.get(m) ?? 0;
      return isSmallCell(n) || sVisits.groups[g] === null ? null : n;
    }),
    total: (() => {
      const n = exactPersons.get(null) ?? 0;
      return isSmallCell(n) || sVisits.total === null ? null : n;
    })(),
  };

  const clinicDaysPerMonth = visits.map((days) => days.filter((n) => n > 0).length);

  // diagnoses: codes listed in any view of the year
  const topByMonth = range.months.map((_, g) =>
    byExactRank(new Map([...perCode].map(([code, leaves]) => [code, sum(leaves[g])]))),
  );
  const topYear = byExactRank(
    new Map([...perCode].map(([code, leaves]) => [code, sum(leaves.map(sum))])),
  );
  const listed = [...new Set([...topYear, ...topByMonth.flat()])].sort();

  // a code cell is hidden too when "visits without this code" (the
  // published visits minus it) would be 1-4
  const visitMonth = visits.map(sum);
  const visitYear = sum(visitMonth);
  const series = listed.map((code) => {
    const leaves = perCode.get(code)!;
    return suppressHierarchy(leaves, {
      forcedLeaves: leaves.map((days, g) =>
        days.map((n, i) => sVisits.leaves[g][i] !== null && isSmallCell(visits[g][i] - n)),
      ),
      forcedGroups: leaves.map(
        (days, g) => sVisits.groups[g] !== null && isSmallCell(visitMonth[g] - sum(days)),
      ),
      forceTotal: sVisits.total !== null && isSmallCell(visitYear - sum(leaves.map(sum))),
    });
  });

  const nameRows =
    listed.length > 0
      ? await query<DxNameRow>(
          eyeDxNamesSql(listed.length),
          Object.fromEntries(listed.map((code, i) => [`c${i}`, code])),
        )
      : [];
  const names = new Map(nameRows.map((r) => [r.code, r]));

  // Exactly one cacheLife call per invocation.
  if (closed) {
    cacheLife("days");
  } else {
    cacheLife("hours");
  }

  return {
    fiscalYear,
    months: range.months,
    daysPerMonth,
    visits: sVisits,
    pterygium: sPterygium,
    cataract: sCataract,
    persons,
    clinicDays: { groups: clinicDaysPerMonth, total: sum(clinicDaysPerMonth) },
    dx: {
      codes: listed.map((code) => ({
        code,
        nameTh: names.get(code)?.name_th ?? "",
        nameEn: names.get(code)?.name_en ?? "",
      })),
      series,
      topByMonth,
      topYear,
    },
  };
}

// --- counts (public) -------------------------------------------------------------

/**
 * Public counts of a period (a month or the fiscal year), read from the
 * fiscal-year model. Rendering contract as getStandardClinicSummary:
 * `await io()` first, render the caller inside <Suspense>. A failure
 * throws (nothing cached).
 */
export async function getEyeCounts(period: EyePeriod): Promise<EyeCounts> {
  await io();
  const range = fiscalYearRange(period.fiscalYear);
  const today = todayIsoDate();
  const end = today < range.end ? today : range.end;
  const model = await loadEyeFy(period.fiscalYear, end, today > range.end);
  return eyeCountsView(model, period);
}

/** Published value of a hierarchy for the period: one month, or the year. */
function periodValue(h: SuppressedTotals, g: number | null): number | null {
  return g === null ? h.total : h.groups[g];
}

/** Bucket values: the days of the month, or the months up to the period end. */
function bucketValues(h: SuppressedHierarchy, g: number | null, monthCount: number): (number | null)[] {
  return g === null ? h.groups.slice(0, monthCount) : h.leaves[g];
}

function eyeCountsView(model: EyeFyModel, period: EyePeriod): EyeCounts {
  const g = period.month ? model.months.indexOf(period.month) : null;
  if (g !== null && g < 0) throw new Error("month outside the fiscal year");
  const monthCount = model.daysPerMonth.filter((n) => n > 0).length;
  const keys =
    g === null
      ? model.months.slice(0, monthCount)
      : Array.from({ length: model.daysPerMonth[g] }, (_, i) => `${period.month}-${String(i + 1).padStart(2, "0")}`);

  const visits = bucketValues(model.visits, g, monthCount);
  // a hidden cell is null and stays null; only a missing index becomes 0
  const at = (xs: (number | null)[], i: number) => (xs[i] === undefined ? 0 : xs[i]);
  const buckets: EyeBucket[] = keys.map((key, i) => ({ key, visits: at(visits, i) }));
  // operations: per month in the year view only (per day = login only)
  const opsBuckets: EyeOpsBucket[] | null =
    g === null
      ? keys.map((key, i) => ({
          key,
          pterygium: at(model.pterygium.groups, i),
          cataract: at(model.cataract.groups, i),
        }))
      : null;

  // diagnoses of the period: the period's list; published value = the
  // model cell; order: published values (desc) then hidden ones by code,
  // so the position of a hidden row says nothing about its value
  const codeIndex = new Map(model.dx.codes.map((c, i) => [c.code, i]));
  const top = g === null ? model.dx.topYear : model.dx.topByMonth[g];
  const rows = top.map((code) => {
    const i = codeIndex.get(code)!;
    const c = model.dx.codes[i];
    return { i, row: { code, nameTh: c.nameTh, nameEn: c.nameEn, visits: periodValue(model.dx.series[i], g) } };
  });
  const order = (a: { row: EyeDxRow }, b: { row: EyeDxRow }) => {
    const x = a.row.visits;
    const y = b.row.visits;
    if (x !== null && y !== null) return y - x || (a.row.code < b.row.code ? -1 : 1);
    if (x === null && y === null) return a.row.code < b.row.code ? -1 : 1;
    return x === null ? 1 : -1;
  };
  const trendCodes = new Set(top.slice(0, TREND_DX));
  const sorted = [...rows].sort(order);
  const trend = sorted.filter((r) => trendCodes.has(r.row.code));
  const trendValues = trend.map((r) => bucketValues(model.dx.series[r.i], g, monthCount));

  return {
    period,
    granularity: g === null ? "month" : "day",
    visits: periodValue(model.visits, g),
    persons: g === null ? model.persons.total : model.persons.groups[g],
    clinicDays: g === null ? model.clinicDays.total : model.clinicDays.groups[g],
    pterygium: periodValue(model.pterygium, g),
    cataract: periodValue(model.cataract, g),
    buckets,
    opsBuckets,
    dx: sorted.map((r) => r.row),
    dxTrend: {
      codes: trend.map((r) => ({ code: r.row.code, name: r.row.nameTh || r.row.nameEn })),
      rows: keys.map((key, k) => ({ key, values: trendValues.map((v) => at(v, k)) })),
    },
    updatedAt: new Date().toISOString(),
  };
}

// --- operations per day (login only) -------------------------------------------------

/**
 * Exact operations per day of the period's month (NOT suppressed). Login
 * only: call it ONLY after hasApprovedSession() / requireSession() (the
 * public counts never contain these). Same rendering contract as
 * getEyeCounts. Throws for a whole-year period.
 */
export async function getEyeDailyOps(period: EyePeriod): Promise<EyeDailyOps> {
  await io();
  if (period.month === null) throw new Error("daily operations need a month");
  const ops = await loadEyeDailyOps(period.start, period.end, period.closed);
  return { period, ...ops, updatedAt: new Date().toISOString() };
}

/** Separate cache entry from the public model (keyed by the month's range). */
async function loadEyeDailyOps(
  start: string,
  end: string,
  closed: boolean,
): Promise<Omit<EyeDailyOps, "period" | "updatedAt">> {
  "use cache";
  cacheTag(DEPT_EYE_CACHE_TAG);

  const rows = await query<OpsRow>(EYE_OPS_SQL, eyeParams(start, end));
  const byDay = new Map(rows.map((r) => [r.d, r]));
  const month = start.slice(0, 7);
  const days = Number(end.slice(8, 10));
  const buckets = Array.from({ length: days }, (_, i) => {
    const key = `${month}-${String(i + 1).padStart(2, "0")}`;
    const r = byDay.get(key);
    return { key, pterygium: num(r?.pterygium), cataract: num(r?.cataract) };
  });

  if (closed) {
    cacheLife("days");
  } else {
    cacheLife("hours");
  }

  return {
    buckets,
    pterygium: sum(buckets.map((b) => b.pterygium)),
    cataract: sum(buckets.map((b) => b.cataract)),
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
  const [opdRows, wardRows, codingRows] = await Promise.all([
    query<OpdRevenueRow>(EYE_OPD_REVENUE_SQL, params),
    query<WardRevenueRow>(EYE_WARD_REVENUE_SQL, params),
    query<WardCodingRow>(EYE_WARD_CODING_SQL, params),
  ]);
  const coding = new Map(codingRows.map((r) => [r.ym, r]));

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
    wardCoding: range.months.map((month) => ({
      month,
      admissions: num(coding.get(month)?.admissions),
      withoutCode: num(coding.get(month)?.without_code),
    })),
    days: [...days.values()].sort((a, b) => (a.key < b.key ? -1 : 1)).map(finishBucket),
    updatedAt: new Date().toISOString(),
  };
}
