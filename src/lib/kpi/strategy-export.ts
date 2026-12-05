import "server-only";

import ExcelJS from "exceljs";

import { PART_NAMES } from "@/lib/kpi/sources/strategy-static";
import { MAX_HA_YEARS } from "@/lib/kpi/strategy-import/parse";
import { cleanCellVal } from "@/lib/kpi/strategy-import/read";
import type {
  Cell,
  FiscalYear,
  HaItem,
  Kpi,
  KpiYear,
  StrategyDashboardData,
} from "@/lib/kpi/strategy-types";

/**
 * Excel export of the current strategy & HA dataset (/strategy) in the
 * SAME layout as the hospital's own sheets, so the file can be edited and
 * imported back (round-trip through src/lib/kpi/strategy-import/*):
 *  - one KPI sheet per fiscal year, newest first:
 *      format "strategy" -> "ผลงาน ปี {year}": ตัวชี้วัดองค์กร | เป้าหมาย |
 *        Q1..Q4 | สรุปผล | ผู้รับผิดชอบ (| เชื่อมโยง HA), "ยุทธศาสตร์ที่ …"
 *        rows, "K1. ชื่อ" rows, then the summary table (ยุทธศาสตร์ | …)
 *      format "goal" -> "ปี {year}": Goal rows (year in column B of the
 *        first one), "O1. …" rows, K rows with their "-" sub-rows, then
 *        the summary table (Goal | …)
 *  - "HA-Part 1".."HA-Part 4": header ข้อมูล/ตัวชี้วัด | เป้าหมาย | ปี … (the
 *    last MAX_HA_YEARS of haYears), section rows ("I-1 …") and items.
 *
 * HA item names are composed by the parser from the rows around them
 * ("parent › child", "parent (target)"). The exporter mirrors the
 * parser's state (current section / parent metric) and, per item, picks
 * the first row layout that reads back as exactly that item, adding a
 * parent row only when needed. Aggregates only, no patient data. Owner
 * names (staff) are part of the dataset shown on the page.
 */

const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFE2E8F0" },
};
const GROUP_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF1F5F9" },
};

type RowStyle = "header" | "group" | "sub" | "plain";

/** One sheet as plain rows (before styling). */
export interface ExportSheet {
  name: string;
  rows: Cell[][];
  styles: RowStyle[];
  widths: number[];
}

class SheetBuilder {
  readonly rows: Cell[][] = [];
  readonly styles: RowStyle[] = [];
  push(row: Cell[], style: RowStyle = "plain"): void {
    this.rows.push(row);
    this.styles.push(style);
  }
  blank(): void {
    this.push([]);
  }
}

const NUMERIC_TEXT_RE = /^-?\d+(\.\d+)?$/;

/** A cell as written: numeric text that reads back identically becomes a number (no "number stored as text"). */
function excelValue(v: Cell): Cell {
  if (typeof v === "string" && NUMERIC_TEXT_RE.test(v) && String(cleanCellVal(v)) === v) {
    return Number(v);
  }
  return v;
}

/** What the importer reads from a written cell, as text (String(cleanCellVal(..)) like the parser). */
function readBack(v: Cell): string {
  return String(cleanCellVal(excelValue(v)));
}

function squash(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

// ------------------------------------------------------------------ KPI

function kpiRowLabel(k: Kpi, name = k.name): string {
  return `${k.code}. ${name}`;
}

/**
 * Splits a Goal-format KPI name into its base name and the "-" sub-rows the
 * parser appended (" (-Happy body: 59.72)"), when writing them back gives
 * exactly the same name; otherwise the whole name stays on the K row.
 */
function goalSubRows(name: string): { base: string; subs: { label: string; value: Cell }[] } {
  const subs: { label: string; value: Cell }[] = [];
  let base = name;
  const re = / \((-[^()]*?): ([^()]*)\)$/;
  for (let m = base.match(re); m; m = base.match(re)) {
    const label = m[1].trim();
    const text = m[2];
    const value: Cell = NUMERIC_TEXT_RE.test(text) ? Number(text) : text;
    // The parser appends `${c0}: ${vals[5]}` with cleaned cells.
    if (label !== m[1] || String(cleanCellVal(excelValue(value))) !== text) break;
    subs.unshift({ label, value });
    base = base.slice(0, m.index);
  }
  if (subs.length === 0 || squash(base) !== base || base === "") return { base: name, subs: [] };
  return { base, subs };
}

/** Emits group rows so that groups appear in index order (the parser numbers them by first appearance). */
function groupEmitter(
  sb: SheetBuilder,
  groups: string[],
  row: (g: number) => Cell[],
): { switchTo: (g: number) => void; finish: () => void } {
  const emitted = new Set<number>();
  let current = -1;
  const emit = (g: number) => {
    sb.push(row(g), "group");
    emitted.add(g);
    current = g;
  };
  return {
    switchTo(g: number) {
      if (g === current || groups[g] === undefined) return;
      for (let i = 0; i < g; i++) if (!emitted.has(i)) emit(i);
      emit(g);
    },
    finish() {
      for (let i = 0; i < groups.length; i++) if (!emitted.has(i)) emit(i);
    },
  };
}

function strategySheet(block: KpiYear): ExportSheet {
  const sb = new SheetBuilder();
  const hasLinks = Object.keys(block.haLinks).length > 0;
  const header: Cell[] = [
    "ตัวชี้วัดองค์กร",
    "เป้าหมาย",
    "Q1",
    "Q2",
    "Q3",
    "Q4",
    "สรุปผล",
    "ผู้รับผิดชอบ",
  ];
  if (hasLinks) header.push("เชื่อมโยง HA");
  sb.push(header, "header");

  const groups = groupEmitter(sb, block.groups, (g) => [block.groups[g]]);
  for (const k of block.kpis) {
    groups.switchTo(k.groupIdx);
    const row: Cell[] = [
      kpiRowLabel(k),
      k.target,
      ...k.q,
      k.status === 1 ? "ผ่าน" : "ไม่ผ่าน",
      k.owner,
    ];
    const link = block.haLinks[k.code];
    if (link) row.push(link);
    sb.push(row);
  }
  groups.finish();

  if (block.summary.length > 0) {
    sb.blank();
    sb.push(["", "ยุทธศาสตร์", "จำนวนตัวชี้วัด", "ผ่าน", "ไม่ผ่าน", "ร้อยละ"], "header");
    for (const [label, total, pass, fail, pct] of block.summary) {
      sb.push(["", label, total, pass, fail, pct]);
    }
  }
  return {
    name: `ผลงาน ปี ${block.year}`,
    rows: sb.rows,
    styles: sb.styles,
    widths: [80, 18, 10, 10, 10, 10, 10, 24, ...(hasLinks ? [18] : [])],
  };
}

function goalSheet(block: KpiYear): ExportSheet {
  const sb = new SheetBuilder();
  sb.push(
    ["ตัวชี้วัดองค์กร", "เกณฑ์เป้าหมาย", "Q1", "Q2", "Q3", "Q4", "ผลงาน", "ผู้รับผิดชอบ"],
    "header",
  );
  let yearWritten = false;
  const groups = groupEmitter(sb, block.groups, (g) => {
    // The year in column B of the (first) Goal row, as in the hospital's sheet.
    const row: Cell[] = [block.groups[g], yearWritten ? "" : Number(block.year)];
    yearWritten = true;
    return row;
  });
  let objective: string | null = null;
  for (const k of block.kpis) {
    groups.switchTo(k.groupIdx);
    const obj = k.objective ?? "";
    if (obj !== "" && obj !== objective) {
      sb.push([obj], "group");
      objective = obj;
    }
    const { base, subs } = goalSubRows(k.name);
    sb.push([
      kpiRowLabel(k, base),
      k.target,
      ...k.q,
      k.status === 1 ? "ผ่าน" : "ไม่ผ่าน",
      k.owner,
    ]);
    for (const s of subs) sb.push([s.label, "", "", "", "", s.value], "sub");
  }
  groups.finish();

  if (block.summary.length > 0) {
    sb.blank();
    sb.push(["", "Goal", "จำนวนตัวชี้วัด", "ผ่าน", "ไม่ผ่าน", "ร้อยละ"], "header");
    for (const [label, total, pass, fail, pct] of block.summary) {
      sb.push(["", label, total, pass, fail, pct]);
    }
  }
  return {
    name: `ปี ${block.year}`,
    rows: sb.rows,
    styles: sb.styles,
    widths: [80, 18, 10, 10, 10, 10, 10, 24],
  };
}

// ------------------------------------------------------------------- HA

/** Section header rows the parser recognises ("I-1 …", "II-2.1 …", "III-4 …", "4 ผลลัพธ์ …"). */
const HA_SECTION_RE = /^(I-\d+|II-\d+|III-\d+|\d+\s+ผลลัพธ์)/;
/** Target texts the parser skips on a row with an empty column A. */
const HA_SKIP_TARGETS = new Set(["ปีปัจจุบัน", "เป้าหมายปีปัจจุบัน", "เป้าหมาย", "วันนอน"]);

/** The parser's starting section of a part (parseHaPartRows). */
function defaultSection(partIdx: number): string {
  return partIdx === 1 ? "II-1 การบริหารความเสี่ยง คุณภาพ และความปลอดภัย" : PART_NAMES[partIdx];
}

/** Parser state while reading an HA sheet (mirrors parseHaPartRows). */
interface HaState {
  sec: string;
  parent: string | null;
  count: number;
  lastName: string;
}

interface PlannedRow {
  c0: string;
  c1: string;
  /** Item row: its values; parent / section rows: none. */
  values?: Cell[];
  style: RowStyle;
}

/** Applies one row to the state like parseHaPartRows; returns the item it creates, if any. */
function simulateHaRow(
  st: HaState,
  row: PlannedRow,
): { name: string; target: string; sec: string } | null {
  const c0 = readBack(row.c0);
  const c1 = readBack(row.c1);
  const hasData = (row.values ?? []).some((v) => cleanCellVal(excelValue(v)) !== "");
  if (c0 === "" && c1 === "" && !hasData) return null;
  if (c0 === "ข้อมูล/ตัวชี้วัด" || c0 === "ตัวชี้วัด" || (c0 === "" && HA_SKIP_TARGETS.has(c1))) {
    return null;
  }
  if (!hasData && c1 === "") {
    if (HA_SECTION_RE.test(c0)) {
      st.sec = squash(c0);
      st.parent = null;
      return null;
    }
    if (c0 && c0[0] !== "(" && c0[0] !== "-" && c0[0] !== "·") {
      st.parent = squash(c0);
      return null;
    }
  }
  if (c0 === "" && c1 === "" && st.count > 0) return null; // continuation (never planned)
  if (c0 === "" && c1 !== "" && st.count > 0) {
    const name = `${st.parent || st.lastName} (${c1})`;
    st.count++;
    st.lastName = name;
    return { name, target: c1, sec: st.sec };
  }
  if (!hasData && c1 !== "") {
    st.parent = squash(c0);
    return null;
  }
  if (!hasData) return null;
  const clean = squash(c0);
  let name = clean;
  if (
    (clean.length <= 22 || clean[0] === "-" || clean[0] === "·") &&
    st.parent &&
    !st.parent.includes(clean)
  ) {
    name = `${st.parent} › ${clean}`;
  } else {
    st.parent = clean;
  }
  st.count++;
  st.lastName = name;
  return { name, target: c1 || "-", sec: st.sec };
}

/** Candidate layouts for one item, most natural first. */
function haCandidates(it: HaItem, values: Cell[], st: HaState): PlannedRow[][] {
  const item = (c0: string, c1 = it.target): PlannedRow => ({ c0, c1, values, style: "plain" });
  const parentRows = (p: string): PlannedRow[] => [
    { c0: p, c1: "", style: "group" },
    { c0: p, c1: "-", style: "group" },
  ];
  const out: PlannedRow[][] = [];
  // "parent › child": the child alone (parent already current), then
  // with its parent row (the hospital's own layout).
  const parts = it.name.split(" › ");
  const splits = parts.slice(1).map((_, i) => ({
    p: parts.slice(0, i + 1).join(" › "),
    c: parts.slice(i + 1).join(" › "),
  }));
  for (const { c } of splits) out.push([item(c)]);
  // "parent (target)" on a row with an empty column A
  out.push([item("")]);
  for (const { p, c } of splits) out.push([parentRows(p)[0], item(c)]);
  out.push([item(it.name)]);
  for (const { p, c } of splits) out.push([parentRows(p)[1], item(c)]);
  const suffix = ` (${it.target})`;
  if (it.name.endsWith(suffix)) {
    const base = it.name.slice(0, -suffix.length);
    for (const pr of parentRows(base)) out.push([pr, item("")]);
  }
  // reset the parent metric: repeat the section header, or the name itself as parent
  out.push([{ c0: st.sec, c1: "", style: "group" }, item(it.name)]);
  for (const pr of parentRows(it.name)) out.push([pr, item(it.name)]);
  return out;
}

function haSheet(partIdx: number, items: HaItem[], years: FiscalYear[]): ExportSheet {
  const sb = new SheetBuilder();
  sb.push(["ข้อมูล/ตัวชี้วัด", "เป้าหมาย", ...years.map((y) => `ปี ${y}`)], "header");
  const st: HaState = { sec: defaultSection(partIdx), parent: null, count: 0, lastName: "" };
  const emit = (r: PlannedRow) => sb.push([r.c0, r.c1, ...(r.values ?? [])], r.style);

  for (const it of items) {
    if (it.secName !== st.sec) {
      const sec: PlannedRow = { c0: it.secName, c1: "", style: "group" };
      simulateHaRow(st, sec);
      emit(sec);
    }
    const values = years.map((y) => it.values[y] ?? "");
    let chosen: PlannedRow[] | null = null;
    for (const plan of haCandidates(it, values, st)) {
      const trial: HaState = { ...st };
      let made: ReturnType<typeof simulateHaRow> = null;
      let extra = false;
      for (const r of plan) {
        const res = simulateHaRow(trial, r);
        if (res && made) extra = true;
        if (res) made = res;
      }
      if (
        !extra &&
        made &&
        made.name === it.name &&
        made.target === it.target &&
        made.sec === it.secName
      ) {
        chosen = plan;
        Object.assign(st, trial);
        break;
      }
    }
    if (!chosen) {
      // Not representable in the sheet layout: write it plainly (best effort).
      chosen = [{ c0: it.name, c1: it.target, values, style: "plain" }];
      for (const r of chosen) simulateHaRow(st, r);
    }
    for (const r of chosen) emit(r);
  }
  return {
    name: `HA-Part ${partIdx + 1}`,
    rows: sb.rows,
    styles: sb.styles,
    widths: [80, 18, ...years.map(() => 14)],
  };
}

// ------------------------------------------------------------- workbook

/** The sheets of the export, as plain rows (exported for tests). */
export function buildStrategySheets(data: StrategyDashboardData): ExportSheet[] {
  const sheets: ExportSheet[] = [];
  const kpiYears = [...data.kpiYears].sort((a, b) => Number(b.year) - Number(a.year));
  for (const block of kpiYears) {
    sheets.push(block.format === "goal" ? goalSheet(block) : strategySheet(block));
  }
  // At most MAX_HA_YEARS year columns are read back; older years stay in
  // the dataset on re-import (values of years not in the file are kept).
  const years = data.haYears.slice(-MAX_HA_YEARS);
  if (years.length > 0) {
    for (let p = 0; p < PART_NAMES.length; p++) {
      const items = data.haItems.filter((it) => it.partIdx === p);
      if (items.length > 0) sheets.push(haSheet(p, items, years));
    }
  }
  return sheets;
}

function writeSheet(wb: ExcelJS.Workbook, sheet: ExportSheet): void {
  const ws = wb.addWorksheet(sheet.name, {
    views: [{ state: "frozen", ySplit: 1, xSplit: 0 }],
  });
  ws.columns = sheet.widths.map((width) => ({ width }));
  sheet.rows.forEach((cells, i) => {
    const row = ws.getRow(i + 1);
    cells.forEach((v, c) => {
      if (v !== "") row.getCell(c + 1).value = excelValue(v);
    });
    const style = sheet.styles[i];
    if (style === "header") {
      row.font = { bold: true };
      for (let c = 1; c <= Math.max(cells.length, 1); c++) {
        const cell = row.getCell(c);
        if (cells[c - 1] === "" || cells[c - 1] === undefined) continue;
        cell.fill = HEADER_FILL;
        cell.border = { bottom: { style: "thin", color: { argb: "FF94A3B8" } } };
        cell.alignment = { vertical: "middle", horizontal: c === 1 ? "left" : "center" };
      }
    } else if (style === "group") {
      row.font = { bold: true };
      row.getCell(1).fill = GROUP_FILL;
    } else if (style === "sub") {
      row.getCell(1).alignment = { indent: 1 };
    }
  });
}

/**
 * The current dataset as an .xlsx in the hospital's sheet layout (see the
 * module comment); importing the file back gives the same dataset.
 */
export async function buildStrategyWorkbook(data: StrategyDashboardData): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "bkh-kpi";
  wb.created = new Date();
  const sheets = buildStrategySheets(data);
  if (sheets.length === 0) {
    const ws = wb.addWorksheet("ข้อมูล");
    ws.getCell("A1").value = "ยังไม่มีข้อมูลตัวชี้วัดยุทธศาสตร์และ HA";
  }
  for (const sheet of sheets) writeSheet(wb, sheet);
  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}
