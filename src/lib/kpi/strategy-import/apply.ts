import "server-only";

import { PART_NAMES } from "@/lib/kpi/sources/strategy-static";
import type {
  ImportBlockSummary,
  ImportParseResult,
  ImportPreview,
  ParsedHaPart,
} from "@/lib/kpi/strategy-import-types";
import type {
  Cell,
  HaItem,
  HaSection,
  Kpi,
  StrategyDashboardData,
} from "@/lib/kpi/strategy-types";

import { goalShort, strategyShort } from "./parse";

/**
 * Applies a parsed import to the current dataset (whole blocks only) and
 * builds the admin preview (old vs new per block). Pure functions; the
 * caller stores the result.
 */

const MAX_EXAMPLES = 20;
const YEAR_LABELS = ["2565", "2566", "2567", "2568", "2569"];

function partName(partIdx: number): string {
  return PART_NAMES[partIdx] || "";
}

/** Re-indexes KPIs and recomputes the group labels from the group lists (as strategy-static.ts does). */
function normaliseKpis(kpis: Kpi[], groups: string[], year: 2569 | 2568): Kpi[] {
  return kpis.map((k, idx) => {
    if (year === 2569) {
      return {
        ...k,
        idx,
        groupName: groups[k.groupIdx] || "ไม่ระบุ",
        groupShort: strategyShort(groups[k.groupIdx]),
      };
    }
    const goal = groups[k.groupIdx] || "ไม่ระบุ";
    return { ...k, idx, groupName: goal, groupShort: goalShort(goal) };
  });
}

/** Rebuilds HA sections / items part by part: imported parts replace, others keep the base rows. */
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
    if (upd) {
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
          years: [...it.years],
        });
      }
    } else {
      const idMap = new Map<number, number>();
      for (const s of base.haSections.filter((s) => s.partIdx === p)) {
        const id = haSections.length;
        idMap.set(s.id, id);
        haSections.push({ ...s, id, partName: name });
      }
      for (const it of base.haItems.filter((it) => it.partIdx === p)) {
        haItems.push({ ...it, idx: haItems.length, secId: idMap.get(it.secId) ?? 0 });
      }
    }
  }
  return { haSections, haItems };
}

/**
 * The dataset after the import: KPI 2569 (with strategies, summary and
 * HA links), KPI 2568 (with goals and summary) and each imported HA part
 * replace the matching block of `base`; everything else, incl. `source`,
 * is kept.
 */
export function applyImport(
  base: StrategyDashboardData,
  parsed: ImportParseResult,
): StrategyDashboardData {
  const next: StrategyDashboardData = { ...base };
  if (parsed.kpi2569) {
    next.strat69 = [...parsed.kpi2569.strat69];
    next.kpi2569 = normaliseKpis(parsed.kpi2569.kpis, next.strat69, 2569);
    next.summary69 = parsed.kpi2569.summary.map((r) => [...r]);
    next.haLinks = { ...parsed.kpi2569.haLinks };
  }
  if (parsed.kpi2568) {
    next.goals68 = [...parsed.kpi2568.goals68];
    next.kpi2568 = normaliseKpis(parsed.kpi2568.kpis, next.goals68, 2568);
    next.summary68 = parsed.kpi2568.summary.map((r) => [...r]);
  }
  if (parsed.haParts.length > 0) {
    const { haSections, haItems } = mergeHaParts(base, parsed.haParts);
    next.haSections = haSections;
    next.haItems = haItems;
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
 * (changes first, then additions, then removals).
 */
function compareRows(
  oldRows: CompareRow[],
  newRows: CompareRow[],
): Pick<ImportBlockSummary, "changed" | "added" | "removed" | "examples"> {
  const pool = new Map<string, CompareRow[]>();
  for (const o of oldRows) {
    const list = pool.get(o.key);
    if (list) list.push(o);
    else pool.set(o.key, [o]);
  }
  const changedEx: string[] = [];
  const addedEx: string[] = [];
  let changed = 0;
  let added = 0;
  for (const n of newRows) {
    const o = pool.get(n.key)?.shift();
    if (!o) {
      added++;
      addedEx.push(`เพิ่มใหม่: ${shorten(n.label)}`);
      continue;
    }
    const diffs: string[] = [];
    n.fields.forEach(([field, value], i) => {
      const old = o.fields[i]?.[1] ?? "";
      if (old !== value) diffs.push(`${field} ${showCell(old)} -> ${showCell(value)}`);
    });
    if (diffs.length) {
      changed++;
      changedEx.push(`${shorten(n.label)}: ${diffs.join(", ")}`);
    }
  }
  const removedRows = [...pool.values()].flat();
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

function haRow(it: { name: string; target: string; years: Cell[] }, partIdx: number): CompareRow {
  return {
    key: `${partIdx}|${it.name}|${it.target}`,
    label: it.name,
    fields: it.years.map((v, i): [string, Cell] => [`ปี ${YEAR_LABELS[i]}`, v]),
  };
}

/**
 * What the admin sees before confirming: per imported block the old / new
 * row counts and changed / added / removed rows (KPIs matched by name, HA
 * items by part + name + target). `canCommit` needs at least one block
 * and no "error" issue.
 */
export function previewImport(
  base: StrategyDashboardData,
  parsed: ImportParseResult,
): ImportPreview {
  const blocks: ImportBlockSummary[] = [];
  const next = applyImport(base, parsed);

  if (parsed.kpi2569) {
    blocks.push({
      block: "kpi2569",
      label: "KPI ยุทธศาสตร์ ปี 2569",
      oldCount: base.kpi2569.length,
      newCount: next.kpi2569.length,
      ...compareRows(base.kpi2569.map(kpiRow), next.kpi2569.map(kpiRow)),
    });
  }
  if (parsed.kpi2568) {
    blocks.push({
      block: "kpi2568",
      label: "KPI ยุทธศาสตร์ ปี 2568",
      oldCount: base.kpi2568.length,
      newCount: next.kpi2568.length,
      ...compareRows(base.kpi2568.map(kpiRow), next.kpi2568.map(kpiRow)),
    });
  }
  for (const part of parsed.haParts) {
    const p = part.partIdx;
    const oldItems = base.haItems.filter((it) => it.partIdx === p);
    blocks.push({
      block: "haPart",
      label: `มาตรฐาน HA ${partName(p).split(":")[0]}`,
      partIdx: p,
      oldCount: oldItems.length,
      newCount: part.items.length,
      ...compareRows(
        oldItems.map((it) => haRow(it, p)),
        part.items.map((it) => haRow(it, p)),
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
