import "server-only";

import type {
  Cell,
  FiscalYear,
  HaItem,
  HaSection,
  Kpi,
  KpiSummaryRow,
  KpiYear,
  StrategyDashboardData,
} from "@/lib/kpi/strategy-types";

/**
 * Normalizes a stored strategy dataset (erp.strategy_dataset.data, jsonb)
 * into the current contract. Accepts:
 *  - the current shape (kpiYears / haYears / HaItem.values), and
 *  - the PR #40 shape (kpi2569, kpi2568, strat69, goals68, summary69,
 *    summary68, haLinks, haItems[].years = 5-tuple 2565..2569),
 * so versions written before fiscal years came from the data still show
 * and can be restored. Pure; returns null when the value is unusable (the
 * page then falls back to the static dataset instead of crashing).
 * `source` is never read: it is derived from the row.
 */

export type NormalizedStrategyData = Omit<StrategyDashboardData, "source">;

/** HA years of the PR #40 shape (the 5 value columns, in order). */
const LEGACY_HA_YEARS: FiscalYear[] = ["2565", "2566", "2567", "2568", "2569"];

const YEAR_RE = /^\d{4}$/;

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function isCell(v: unknown): v is Cell {
  return typeof v === "string" || (typeof v === "number" && Number.isFinite(v));
}

function str(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

function int(v: unknown): number | null {
  return typeof v === "number" && Number.isSafeInteger(v) ? v : null;
}

/** Every element mapped, or null when one is invalid. */
function mapAll<T>(v: unknown, fn: (x: unknown, i: number) => T | null): T[] | null {
  if (!Array.isArray(v)) return null;
  const out: T[] = [];
  for (let i = 0; i < v.length; i++) {
    const x = fn(v[i], i);
    if (x === null) return null;
    out.push(x);
  }
  return out;
}

function stringList(v: unknown): string[] | null {
  return mapAll(v, str);
}

function stringRecord(v: unknown): Record<string, string> | null {
  if (!isObj(v)) return null;
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v)) {
    if (typeof val !== "string") return null;
    out[k] = val;
  }
  return out;
}

function summaryRow(v: unknown): KpiSummaryRow | null {
  if (!Array.isArray(v) || v.length !== 5) return null;
  const [label, ...nums] = v;
  if (typeof label !== "string") return null;
  if (!nums.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  return [label, nums[0] as number, nums[1] as number, nums[2] as number, nums[3] as number];
}

function kpi(v: unknown): Kpi | null {
  if (!isObj(v)) return null;
  const idx = int(v.idx);
  const groupIdx = int(v.groupIdx);
  const code = str(v.code);
  const name = str(v.name);
  const groupName = str(v.groupName);
  const groupShort = str(v.groupShort);
  const target = str(v.target);
  const owner = str(v.owner);
  const q = v.q;
  if (
    idx === null ||
    groupIdx === null ||
    code === null ||
    name === null ||
    groupName === null ||
    groupShort === null ||
    target === null ||
    owner === null ||
    !Array.isArray(q) ||
    q.length !== 4 ||
    !q.every(isCell) ||
    (v.status !== 0 && v.status !== 1) ||
    (v.objective !== undefined && typeof v.objective !== "string")
  ) {
    return null;
  }
  const out: Kpi = {
    idx,
    code,
    name,
    groupIdx,
    groupName,
    groupShort,
    target,
    q: [q[0], q[1], q[2], q[3]],
    status: v.status,
    owner,
  };
  if (typeof v.objective === "string") out.objective = v.objective;
  return out;
}

function kpiYear(v: unknown): KpiYear | null {
  if (!isObj(v)) return null;
  const year = str(v.year);
  const groups = stringList(v.groups);
  const kpis = mapAll(v.kpis, kpi);
  const summary = mapAll(v.summary, summaryRow);
  const haLinks = stringRecord(v.haLinks);
  if (
    year === null ||
    !YEAR_RE.test(year) ||
    (v.format !== "strategy" && v.format !== "goal") ||
    !groups ||
    !kpis ||
    !summary ||
    !haLinks
  ) {
    return null;
  }
  return { year, format: v.format, groups, kpis, summary, haLinks };
}

function haSection(v: unknown): HaSection | null {
  if (!isObj(v)) return null;
  const id = int(v.id);
  const partIdx = int(v.partIdx);
  const partName = str(v.partName);
  const secName = str(v.secName);
  if (id === null || partIdx === null || partName === null || secName === null) return null;
  return { id, partIdx, partName, secName };
}

/** HA item; `values` from the new shape or from the legacy 5-tuple `years`. */
function haItem(v: unknown): HaItem | null {
  if (!isObj(v)) return null;
  const idx = int(v.idx);
  const secId = int(v.secId);
  const partIdx = int(v.partIdx);
  const partName = str(v.partName);
  const secName = str(v.secName);
  const name = str(v.name);
  const target = str(v.target);
  if (
    idx === null ||
    secId === null ||
    partIdx === null ||
    partName === null ||
    secName === null ||
    name === null ||
    target === null
  ) {
    return null;
  }
  let values: Record<FiscalYear, Cell>;
  if (isObj(v.values)) {
    values = {};
    for (const [year, cell] of Object.entries(v.values)) {
      if (!YEAR_RE.test(year) || !isCell(cell)) return null;
      values[year] = cell;
    }
  } else if (
    Array.isArray(v.years) &&
    v.years.length === LEGACY_HA_YEARS.length &&
    v.years.every(isCell)
  ) {
    const cells = v.years;
    values = Object.fromEntries(LEGACY_HA_YEARS.map((year, i): [FiscalYear, Cell] => [year, cells[i]]));
  } else {
    return null;
  }
  return { idx, secId, partIdx, partName, secName, name, target, values };
}

function sortYears(years: Iterable<FiscalYear>): FiscalYear[] {
  return [...new Set(years)].sort();
}

/** HA part of both shapes (identical apart from the item values). */
function haBlock(
  obj: Obj,
): Pick<NormalizedStrategyData, "partNames" | "haSections" | "haItems"> | null {
  const partNames = stringList(obj.partNames);
  const haSections = mapAll(obj.haSections, haSection);
  const haItems = mapAll(obj.haItems, haItem);
  if (!partNames || !haSections || !haItems) return null;
  return { partNames, haSections, haItems };
}

function normalizeCurrent(obj: Obj): NormalizedStrategyData | null {
  const kpiYears = mapAll(obj.kpiYears, kpiYear);
  const haYears = stringList(obj.haYears);
  const ha = haBlock(obj);
  if (!kpiYears || !haYears || !haYears.every((y) => YEAR_RE.test(y)) || !ha) return null;
  // One block per year, ascending (the last one wins on a duplicate).
  const byYear = new Map(kpiYears.map((k) => [k.year, k]));
  const years = new Set(haYears);
  for (const it of ha.haItems) for (const y of Object.keys(it.values)) years.add(y);
  return {
    kpiYears: sortYears(byYear.keys()).map((y) => byYear.get(y) as KpiYear),
    ...ha,
    haYears: sortYears(years),
  };
}

/** PR #40 shape: KPI 2568 (goal format) + 2569 (strategy format), HA 2565..2569 by position. */
function normalizeLegacy(obj: Obj): NormalizedStrategyData | null {
  const kpi2569 = mapAll(obj.kpi2569, kpi);
  const kpi2568 = mapAll(obj.kpi2568, kpi);
  const strat69 = stringList(obj.strat69);
  const goals68 = stringList(obj.goals68);
  const summary69 = mapAll(obj.summary69, summaryRow);
  const summary68 = mapAll(obj.summary68, summaryRow);
  const haLinks = obj.haLinks === undefined ? {} : stringRecord(obj.haLinks);
  const ha = haBlock(obj);
  if (!kpi2569 || !kpi2568 || !strat69 || !goals68 || !summary69 || !summary68 || !haLinks || !ha) {
    return null;
  }
  const kpiYears: KpiYear[] = [];
  if (kpi2568.length > 0 || goals68.length > 0) {
    kpiYears.push({
      year: "2568",
      format: "goal",
      groups: goals68,
      kpis: kpi2568,
      summary: summary68,
      haLinks: {},
    });
  }
  if (kpi2569.length > 0 || strat69.length > 0) {
    kpiYears.push({
      year: "2569",
      format: "strategy",
      groups: strat69,
      kpis: kpi2569,
      summary: summary69,
      haLinks,
    });
  }
  return { kpiYears, ...ha, haYears: [...LEGACY_HA_YEARS] };
}

/**
 * A stored dataset in the current contract (without `source`), or null
 * when `raw` is neither the current nor the PR #40 shape.
 */
export function normalizeStrategyData(raw: unknown): NormalizedStrategyData | null {
  if (!isObj(raw)) return null;
  if (Array.isArray(raw.kpiYears)) return normalizeCurrent(raw);
  if (Array.isArray(raw.kpi2569) || Array.isArray(raw.kpi2568)) return normalizeLegacy(raw);
  return null;
}
