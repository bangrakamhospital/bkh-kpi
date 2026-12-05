import "server-only";

import { PART_NAMES } from "@/lib/kpi/sources/strategy-static";
import type {
  ImportBlockSummary,
  ImportParseResult,
  ImportPreview,
  ParsedHaPart,
  ParsedKpiYear,
} from "@/lib/kpi/strategy-import-types";
import type {
  Cell,
  FiscalYear,
  HaItem,
  HaSection,
  Kpi,
  KpiYear,
  StrategyDashboardData,
} from "@/lib/kpi/strategy-types";

import { formatYears, goalShort, strategyShort } from "./parse";

/**
 * Applies a parsed import to the current dataset and builds the admin
 * preview (old vs new per block). Pure functions; the caller stores the
 * result. Rules (see strategy-import-types.ts):
 *  - KPI: each fiscal year in the file replaces that year's block (or
 *    adds it); other years stay.
 *  - HA: each part in the file brings its sections and items; per item,
 *    the file's years take the file's values ("" clears) and the other
 *    years keep the values of the matching current item (part + name +
 *    target, duplicates consumed in order). haYears = union of all years.
 */

const MAX_EXAMPLES = 20;

function partName(partIdx: number): string {
  return PART_NAMES[partIdx] || "";
}

function partRoman(partIdx: number): string {
  return partName(partIdx).split(":")[0];
}

function sortYears(years: Iterable<FiscalYear>): FiscalYear[] {
  return [...new Set(years)].sort((a, b) => Number(a) - Number(b));
}

/** Re-indexes KPIs and recomputes the group labels from the groups (as strategy-static.ts does). */
function normaliseKpiYear(block: ParsedKpiYear): KpiYear {
  const { groups, format } = block;
  const kpis = block.kpis.map((k, idx): Kpi => {
    const name = groups[k.groupIdx];
    if (format === "strategy") {
      return { ...k, idx, q: [...k.q], groupName: name || "ไม่ระบุ", groupShort: strategyShort(name) };
    }
    const goal = name || "ไม่ระบุ";
    return { ...k, idx, q: [...k.q], groupName: goal, groupShort: goalShort(goal) };
  });
  return {
    year: block.year,
    format,
    groups: [...groups],
    kpis,
    summary: block.summary.map((r) => [...r]),
    haLinks: { ...block.haLinks },
  };
}

/** KPI blocks after the import: imported years replace / add, ascending by year. */
function mergeKpiYears(base: KpiYear[], imported: ParsedKpiYear[]): KpiYear[] {
  const byYear = new Map(base.map((k) => [k.year, k]));
  for (const block of imported) byYear.set(block.year, normaliseKpiYear(block));
  return sortYears(byYear.keys()).map((y) => byYear.get(y) as KpiYear);
}

/** Match key of an HA item (within one part). */
function haKey(it: { name: string; target: string }): string {
  return `${it.name}|${it.target}`;
}

/** Pops matching items in order: duplicates are consumed one by one. */
class ItemPool<T> {
  private readonly byKey = new Map<string, T[]>();
  constructor(items: T[], key: (it: T) => string) {
    for (const it of items) {
      const k = key(it);
      const list = this.byKey.get(k);
      if (list) list.push(it);
      else this.byKey.set(k, [it]);
    }
  }
  take(k: string): T | undefined {
    return this.byKey.get(k)?.shift();
  }
  rest(): T[] {
    return [...this.byKey.values()].flat();
  }
}

/** The values of an imported item: the file's years over the matched current item's values. */
function mergeValues(
  part: ParsedHaPart,
  fileValues: Record<FiscalYear, Cell>,
  old: HaItem | undefined,
): Record<FiscalYear, Cell> {
  const values: Record<FiscalYear, Cell> = {};
  const inFile = new Set(part.years);
  if (old) {
    for (const [y, v] of Object.entries(old.values)) if (!inFile.has(y)) values[y] = v;
  }
  for (const y of part.years) values[y] = fileValues[y] ?? "";
  // Ascending key order keeps the stored JSON readable.
  return Object.fromEntries(sortYears(Object.keys(values)).map((y) => [y, values[y]]));
}

/** Rebuilds HA sections / items part by part: imported parts from the file, others kept. */
function mergeHaParts(
  base: StrategyDashboardData,
  parts: ParsedHaPart[],
): { haSections: HaSection[]; haItems: HaItem[] } {
  const byPart = new Map(parts.map((p) => [p.partIdx, p]));
  const haSections: HaSection[] = [];
  const haItems: HaItem[] = [];

  for (let p = 0; p < 4; p++) {
    const upd = byPart.get(p);
    const name = partName(p);
    const oldItems = base.haItems.filter((it) => it.partIdx === p);
    if (upd) {
      const pool = new ItemPool(oldItems, haKey);
      const offset = haSections.length;
      upd.sections.forEach((secName, i) => {
        haSections.push({ id: offset + i, partIdx: p, partName: name, secName });
      });
      for (const it of upd.items) {
        const sec = haSections[offset + it.secId];
        haItems.push({
          idx: haItems.length,
          secId: sec.id,
          partIdx: p,
          partName: name,
          secName: sec.secName,
          name: it.name,
          target: it.target,
          values: mergeValues(upd, it.values, pool.take(haKey(it))),
        });
      }
    } else {
      const idMap = new Map<number, number>();
      for (const s of base.haSections.filter((s) => s.partIdx === p)) {
        const id = haSections.length;
        idMap.set(s.id, id);
        haSections.push({ ...s, id, partName: name });
      }
      for (const it of oldItems) {
        haItems.push({
          ...it,
          idx: haItems.length,
          secId: idMap.get(it.secId) ?? 0,
          values: { ...it.values },
        });
      }
    }
  }
  return { haSections, haItems };
}

/**
 * The dataset after the import: imported KPI years and HA parts replace
 * / extend the matching blocks of `base` (rules above); everything else,
 * incl. `source`, is kept.
 */
export function applyImport(
  base: StrategyDashboardData,
  parsed: ImportParseResult,
): StrategyDashboardData {
  const next: StrategyDashboardData = { ...base };
  if (parsed.kpiYears.length > 0) {
    next.kpiYears = mergeKpiYears(base.kpiYears, parsed.kpiYears);
  }
  if (parsed.haParts.length > 0) {
    const { haSections, haItems } = mergeHaParts(base, parsed.haParts);
    next.haSections = haSections;
    next.haItems = haItems;
    next.haYears = sortYears([...base.haYears, ...parsed.haParts.flatMap((p) => p.years)]);
  }
  return next;
}

// ---------------------------------------------------------------- preview

/** A row reduced to a match key and named fields for comparison. */
interface CompareRow {
  key: string;
  label: string;
  fields: [string, Cell][];
}

function showCell(v: Cell): string {
  return typeof v === "number" ? String(v) : `"${v}"`;
}

function shorten(text: string, max = 60): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Matches rows by key (duplicates consumed in order) and counts changed /
 * added / removed rows, with up to MAX_EXAMPLES readable examples
 * (changes first, then additions, then removals). Fields are compared by
 * name; a field missing on the old row counts as "".
 */
function compareRows(
  oldRows: CompareRow[],
  newRows: CompareRow[],
): Pick<ImportBlockSummary, "changed" | "added" | "removed" | "examples"> {
  const pool = new ItemPool(oldRows, (o) => o.key);
  const changedEx: string[] = [];
  const addedEx: string[] = [];
  let changed = 0;
  let added = 0;
  for (const n of newRows) {
    const o = pool.take(n.key);
    if (!o) {
      added++;
      addedEx.push(`เพิ่มใหม่: ${shorten(n.label)}`);
      continue;
    }
    const oldFields = new Map(o.fields);
    const diffs: string[] = [];
    for (const [field, value] of n.fields) {
      const old = oldFields.get(field) ?? "";
      if (old !== value) diffs.push(`${field} ${showCell(old)} -> ${showCell(value)}`);
    }
    if (diffs.length) {
      changed++;
      changedEx.push(`${shorten(n.label)}: ${diffs.join(", ")}`);
    }
  }
  const removedRows = pool.rest();
  const removedEx = removedRows.map((o) => `ไม่มีในไฟล์ใหม่: ${shorten(o.label)}`);
  return {
    changed,
    added,
    removed: removedRows.length,
    examples: [...changedEx, ...addedEx, ...removedEx].slice(0, MAX_EXAMPLES),
  };
}

function kpiRow(k: Kpi): CompareRow {
  const fields: [string, Cell][] = [
    ["รหัส", k.code],
    ["กลุ่ม", k.groupName],
    ["เป้าหมาย", k.target],
    ["Q1", k.q[0]],
    ["Q2", k.q[1]],
    ["Q3", k.q[2]],
    ["Q4", k.q[3]],
    ["สรุปผล", k.status === 1 ? "ผ่าน" : "ไม่ผ่าน"],
    ["ผู้รับผิดชอบ", k.owner],
  ];
  if (k.objective !== undefined) fields.push(["วัตถุประสงค์", k.objective]);
  return { key: k.name, label: `${k.code} ${k.name}`, fields };
}

/** An HA item compared on the file's years only (other years are kept anyway). */
function haRow(
  it: { name: string; target: string; values: Record<FiscalYear, Cell> },
  years: FiscalYear[],
): CompareRow {
  return {
    key: haKey(it),
    label: it.name,
    fields: years.map((y): [string, Cell] => [`ปี ${y}`, it.values[y] ?? ""]),
  };
}

/**
 * What the admin sees before confirming: per imported block the old / new
 * row counts and changed / added / removed rows (KPIs matched by name
 * within the year, HA items by part + name + target on the file's
 * years). `canCommit` needs at least one block and no "error" issue.
 */
export function previewImport(
  base: StrategyDashboardData,
  parsed: ImportParseResult,
): ImportPreview {
  const blocks: ImportBlockSummary[] = [];
  const next = applyImport(base, parsed);

  for (const block of parsed.kpiYears) {
    const old = base.kpiYears.find((k) => k.year === block.year);
    const neu = next.kpiYears.find((k) => k.year === block.year);
    const newKpis = neu?.kpis ?? [];
    const oldKpis = old?.kpis ?? [];
    blocks.push({
      block: "kpi",
      label: `KPI ยุทธศาสตร์ ปี ${block.year} (${old ? "แทนข้อมูลเดิม" : "ปีใหม่"})`,
      year: block.year,
      oldCount: oldKpis.length,
      newCount: newKpis.length,
      ...compareRows(oldKpis.map(kpiRow), newKpis.map(kpiRow)),
    });
  }
  for (const part of parsed.haParts) {
    const p = part.partIdx;
    const oldItems = base.haItems.filter((it) => it.partIdx === p);
    blocks.push({
      block: "haPart",
      label: `มาตรฐาน HA ${partRoman(p)} (ปี ${formatYears(part.years)})`,
      years: [...part.years],
      partIdx: p,
      oldCount: oldItems.length,
      newCount: part.items.length,
      ...compareRows(
        oldItems.map((it) => haRow(it, part.years)),
        part.items.map((it) => haRow(it, part.years)),
      ),
    });
  }

  return {
    blocks,
    issues: parsed.issues,
    skippedSheets: parsed.skippedSheets,
    canCommit: blocks.length > 0 && !parsed.issues.some((i) => i.level === "error"),
  };
}
