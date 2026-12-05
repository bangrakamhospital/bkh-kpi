import "server-only";

import { PART_NAMES } from "@/lib/kpi/sources/strategy-static";
import type {
  ImportIssue,
  ImportParseResult,
  KpiSummaryRow,
  ParsedHaPart,
  ParsedKpiYear,
  SheetGrid,
} from "@/lib/kpi/strategy-import-types";
import type { Cell, FiscalYear, Kpi } from "@/lib/kpi/strategy-types";

import { cleanCellVal } from "./read";

/**
 * Parsers for the hospital's strategy / HA sheets, ported from the former
 * standalone HTML dashboard (parseStratKpi2569Sheet, parseGoalKpiSheet,
 * parseHaPartRows and the routing of processUploadedFiles). Pure
 * functions over SheetGrid.
 *
 * Fiscal years always come from the sheet, never from column positions:
 *  - KPI sheet: the sheet name ("ผลงาน ปี 2570", "2570"), else the year
 *    cell of the Goal row (Goal format), else a title row in the first 5
 *    rows ("… ปี 2570" / "ปีงบประมาณ 2570"). No year = "error" issue.
 *  - HA sheet: the header row(s) "ข้อมูล/ตัวชี้วัด | เป้าหมาย | ปี 2565 |
 *    … | ปี 2569": one value column per year from column C (up to
 *    MAX_HA_YEARS). The latest header applies to the rows below it. No
 *    header = "error" issue.
 */

type Rows = Cell[][];

/** Valid fiscal years (Buddhist era). */
export const MIN_FISCAL_YEAR = 2560;
export const MAX_FISCAL_YEAR = 2600;
/** At most this many year columns (C..L) are read from an HA header. */
export const MAX_HA_YEARS = 10;
/** First value column of an HA table (C). */
const HA_FIRST_COL = 2;

/** Cleaned cell (row r, column c); "" when missing. */
function cellAt(rows: Rows, r: number, c: number): Cell {
  const row = rows[r];
  return Array.isArray(row) ? cleanCellVal(row[c]) : "";
}

function rowVals(rows: Rows, r: number, count: number): Cell[] {
  return Array.from({ length: count }, (_, c) => cellAt(rows, r, c));
}

/** Text of a cell with `|| ""` semantics of the HTML (0 -> ""). */
function looseText(v: Cell | undefined): string {
  return String(v || "").trim();
}

function validYear(n: number): FiscalYear | null {
  return Number.isInteger(n) && n >= MIN_FISCAL_YEAR && n <= MAX_FISCAL_YEAR ? String(n) : null;
}

/**
 * A cell that is exactly a fiscal year: 2570, "2570", "ปี 2570", "ปี2570",
 * "ปีงบประมาณ 2570" (numbers only when `allowNumber`).
 */
export function parseYearCell(v: Cell, allowNumber = true): FiscalYear | null {
  if (typeof v === "number") return allowNumber ? validYear(v) : null;
  const m = v.trim().match(/^(?:ปี(?:งบประมาณ|งบ)?\s*(?:พ\.?\s*ศ\.?)?\s*)?(\d{4})$/);
  if (!m) return null;
  if (!allowNumber && !/^ปี/.test(v.trim())) return null;
  return validYear(Number(m[1]));
}

/** The first valid 4-digit year in a sheet name ("ผลงาน ปี 2570", "KPI2570"). */
export function yearFromSheetName(name: string): FiscalYear | null {
  for (const m of name.matchAll(/(?:^|\D)(\d{4})(?!\d)/g)) {
    const y = validYear(Number(m[1]));
    if (y) return y;
  }
  return null;
}

/** "… ปี 2570" / "ปีงบประมาณ 2570" in a title row (first 5 rows). */
export function yearFromTitleRows(rows: Rows): FiscalYear | null {
  for (let r = 0; r < Math.min(rows.length, 5); r++) {
    const line = (rows[r] || []).map((v) => String(cleanCellVal(v))).join(" ");
    for (const m of line.matchAll(/ปี(?:งบประมาณ|งบ)?\s*(?:พ\.?\s*ศ\.?)?\s*(\d{4})(?!\d)/g)) {
      const y = validYear(Number(m[1]));
      if (y) return y;
    }
  }
  return null;
}

/** Short group label of a strategy (first two words), as in strategy-static.ts. */
export function strategyShort(name: string | undefined): string {
  return (name || "").split(" ").slice(0, 2).join(" ");
}

/** Short group label of a goal ("Goal 1"), as in strategy-static.ts. */
export function goalShort(goal: string): string {
  return goal.split(".")[0] || goal.slice(0, 14);
}

/** Column of the optional "รหัส HA / เชื่อมโยง HA" header (default column I). */
export function detectHaLinkColIdx(rows: Rows): number {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;
    const line = row.map(looseText).join("|");
    if (line.includes("Q1") || line.includes("เป้าหมาย") || line.includes("ผู้รับผิดชอบ")) {
      for (let c = 7; c < Math.min(row.length, 16); c++) {
        const hdr = looseText(row[c]);
        if (hdr && !hdr.includes("ผู้รับผิดชอบ") && /(HA|เชื่อมโยง|มาตรฐาน)/i.test(hdr)) return c;
      }
    }
  }
  return 8;
}

/** "K.12 ชื่อ" -> { code: "K12", name: "ชื่อ" }. */
function splitKpiCode(c0: string): { code: string; name: string } {
  const m = c0.match(/^(K\.?\s*\d+)\.?\s*([\s\S]*)/i);
  if (!m) return { code: c0.slice(0, 4), name: c0 };
  return {
    code: m[1].replace(/\./g, "").replace(/\s+/g, "").toUpperCase(),
    name: m[2].replace(/\s+/g, " ").trim(),
  };
}

const KPI_CODE_RE = /^K\.?\s*\d+/i;

/** "ผ่าน" -> 1, "ไม่ผ่าน" -> 0; anything else -> 0 with a warning. */
function parseStatus(
  text: string,
  code: string,
  row: number,
  ctx: SheetCtx,
): 0 | 1 {
  if (text === "ผ่าน") return 1;
  if (text === "ไม่ผ่าน") return 0;
  ctx.issues.push({
    level: "warning",
    fileName: ctx.fileName,
    sheetName: ctx.sheetName,
    row,
    message: text
      ? `KPI ${code}: สรุปผล "${text}" ไม่ใช่ "ผ่าน" หรือ "ไม่ผ่าน" จึงนับเป็นไม่ผ่าน`
      : `KPI ${code}: ยังไม่กรอกสรุปผล จึงนับเป็นไม่ผ่าน`,
  });
  return 0;
}

function summaryRow(label: string, vals: Cell[]): KpiSummaryRow {
  const pct = Number(vals[5]);
  return [
    label,
    Number(vals[2]) || 0,
    Number(vals[3]) || 0,
    Number(vals[4]) || 0,
    pct ? Math.round(pct * 100) / 100 : 0,
  ];
}

interface SheetCtx {
  fileName: string;
  sheetName: string;
  issues: ImportIssue[];
}

/** A KPI sheet without its fiscal year (decided by the caller). */
type KpiSheetBody = Omit<ParsedKpiYear, "year" | "format">;

/** KPI sheet in strategy format ("ยุทธศาสตร์ที่ ..." rows, K-rows, summary table; 2569 style). */
export function parseStrategyKpiSheet(rows: Rows, ctx: SheetCtx): KpiSheetBody {
  const strats: string[] = [];
  const stratMap = new Map<string, number>();
  const kpis: Kpi[] = [];
  const summary: KpiSummaryRow[] = [];
  const haLinks: Record<string, string> = {};
  let currStratIdx = 0;
  let inSum = false;
  const haColIdx = detectHaLinkColIdx(rows);

  for (let r = 0; r < rows.length; r++) {
    const vals = rowVals(rows, r, 8);
    const haLinkVal = looseText(cellAt(rows, r, haColIdx));
    if (!vals.some((v) => v !== "") && !haLinkVal) continue;
    const c0 = String(vals[0]);
    const c1 = String(vals[1]);

    if (c1 === "ยุทธศาสตร์") {
      inSum = true;
      continue;
    }
    if (inSum) {
      if (c1) summary.push(summaryRow(c1, vals));
      continue;
    }
    if (c0.startsWith("ตัวชี้วัดองค์กร") || c0 === "ตัวชี้วัด") continue;

    if (c0.startsWith("ยุทธศาสตร์ที่")) {
      let idx = stratMap.get(c0);
      if (idx === undefined) {
        idx = strats.length;
        stratMap.set(c0, idx);
        strats.push(c0);
      }
      currStratIdx = idx;
      continue;
    }

    if (KPI_CODE_RE.test(c0)) {
      const { code, name } = splitKpiCode(c0);
      const status = parseStatus(String(vals[6]).trim(), code, r + 1, ctx);
      if (!strats.length) strats.push("ยุทธศาสตร์หลัก");
      const groupName = strats[currStratIdx] || "ไม่ระบุ";
      kpis.push({
        idx: kpis.length,
        code,
        name,
        groupIdx: currStratIdx,
        groupName,
        groupShort: strategyShort(strats[currStratIdx]),
        target: c1 || "-",
        q: [vals[2], vals[3], vals[4], vals[5]],
        status,
        owner: String(vals[7]).trim() || "ไม่ระบุ",
      });
      if (haLinkVal) haLinks[code] = haLinkVal;
    }
  }
  return { groups: strats, kpis, summary, haLinks };
}

/**
 * KPI sheet in Goal format (Goal / O-rows / K-rows / "-" sub-rows,
 * summary table; 2568 style). `detectedYear` = the year cell of a Goal
 * row ("Goal 1 … | 2568"), "" when none.
 */
export function parseGoalKpiSheet(
  rows: Rows,
  ctx: SheetCtx,
): KpiSheetBody & { detectedYear: FiscalYear | "" } {
  const goals: string[] = [];
  const goalMap = new Map<string, number>();
  const objs: string[] = [];
  const objMap = new Map<string, number>();
  const kpis: Kpi[] = [];
  const summary: KpiSummaryRow[] = [];
  let currG = 0;
  let currO = -1;
  let inSum = false;
  let detectedYear: FiscalYear | "" = "";
  const haColIdx = detectHaLinkColIdx(rows);

  for (let r = 0; r < rows.length; r++) {
    const vals = rowVals(rows, r, 8);
    const haLinkVal = looseText(cellAt(rows, r, haColIdx));
    if (!vals.some((v) => v !== "") && !haLinkVal) continue;
    const c0 = String(vals[0]).trim();
    const c1 = String(vals[1]).trim();

    if (c1.toLowerCase() === "goal") {
      inSum = true;
      continue;
    }
    if (inSum) {
      if (vals[2] !== "") summary.push(summaryRow(c1 || "รวม", vals));
      continue;
    }
    if (c0 === "คอลัมน์ 1" || c1 === "เกณฑ์เป้าหมาย") continue;

    if (/^(Goal|Gaol)/i.test(c0)) {
      if (!detectedYear) detectedYear = parseYearCell(vals[1]) ?? "";
      const normG = c0.replace(/^Gaol\.?\s*/i, "Goal ").replace(/^Goal\s*(\d)/i, "Goal $1");
      let idx = goalMap.get(normG);
      if (idx === undefined) {
        idx = goals.length;
        goalMap.set(normG, idx);
        goals.push(normG);
      }
      currG = idx;
      continue;
    }
    if (/^O\d+\./i.test(c0)) {
      let idx = objMap.get(c0);
      if (idx === undefined) {
        idx = objs.length;
        objMap.set(c0, idx);
        objs.push(c0);
      }
      currO = idx;
      continue;
    }
    if (c0.startsWith("-") && kpis.length > 0) {
      kpis[kpis.length - 1].name += ` (${c0}: ${vals[5]})`;
      continue;
    }
    if (KPI_CODE_RE.test(c0)) {
      const { code, name } = splitKpiCode(c0);
      const status = parseStatus(String(vals[6]).trim(), code, r + 1, ctx);
      if (!goals.length) goals.push("Goal หลัก");
      const groupName = goals[currG] || "ไม่ระบุ";
      kpis.push({
        idx: kpis.length,
        code,
        name,
        groupIdx: currG,
        groupName,
        groupShort: goalShort(groupName),
        objective: currO >= 0 ? objs[currO] : "",
        target: c1 || "-",
        q: [vals[2], vals[3], vals[4], vals[5]],
        status,
        owner: String(vals[7]).trim() || "ไม่ระบุ",
      });
    }
  }
  // Goal-format sheets have no HA link column in use.
  return { groups: goals, kpis, summary, haLinks: {}, detectedYear };
}

/** HA part (0..3) from the sheet name ("HA-Part 2") or the section codes in column A. */
export function detectHaPartIdx(sheetName: string, rows: Rows): number {
  const m = sheetName.match(/part[\s_-]*([1-4])/i);
  if (m) return parseInt(m[1], 10) - 1;
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const c0 = String(cellAt(rows, r, 0)).trim();
    if (/^I-\d+/.test(c0)) return 0;
    if (/^II-\d+/.test(c0)) return 1;
    if (/^III-\d+/.test(c0)) return 2;
    if (/^\d+\s*ผลลัพธ์/.test(c0)) return 3;
  }
  return 0;
}

const HA_HEADER_LABEL_RE = /^(ข้อมูล\s*\/\s*)?ตัวชี้วัด$/;

/** Years written as "ปี 2570" etc. (or 2570 after a header label), "ปี 256" = unreadable. */
interface HaHeader {
  years: FiscalYear[];
  /** Header cells that could not be read and were taken as "previous year + 1". */
  guessed: { text: string; year: FiscalYear }[];
  /** A column whose year is not after the previous one (reading stopped there). */
  outOfOrder?: string;
}

/**
 * The year columns of an HA header row, or null when row `r` is not a
 * header. A header has "ข้อมูล/ตัวชี้วัด" / "ตัวชี้วัด" in column A and
 * at least one year from column C, or (without the label) at least two
 * "ปี 25xx" cells from column C. Reading stops at the first empty or
 * non-year cell, after MAX_HA_YEARS columns, or at a year that is not
 * after the previous one.
 */
export function readHaHeader(rows: Rows, r: number): HaHeader | null {
  const labelled = HA_HEADER_LABEL_RE.test(String(cellAt(rows, r, 0)).trim());
  const header: HaHeader = { years: [], guessed: [] };
  for (let c = HA_FIRST_COL; c < HA_FIRST_COL + MAX_HA_YEARS; c++) {
    const v = cellAt(rows, r, c);
    let year = parseYearCell(v, labelled);
    const prev = header.years.at(-1);
    if (!year) {
      // e.g. "ปี 256" (typo) right after "ปี 2568": take the next year.
      if (prev && typeof v === "string" && /^ปี/.test(v)) {
        year = String(Number(prev) + 1);
        header.guessed.push({ text: v, year });
      } else {
        break;
      }
    }
    if (prev && Number(year) <= Number(prev)) {
      header.outOfOrder = String(v);
      break;
    }
    header.years.push(year);
  }
  const minYears = labelled ? 1 : 2;
  return header.years.length - header.guessed.length >= minYears ? header : null;
}

/** "2565–2569" for consecutive years, else "2565, 2567, 2570". */
export function formatYears(years: FiscalYear[]): string {
  if (years.length === 0) return "";
  const consecutive = years.every((y, i) => i === 0 || Number(y) === Number(years[i - 1]) + 1);
  if (years.length > 1 && consecutive) return `${years[0]}–${years[years.length - 1]}`;
  return years.join(", ");
}

/**
 * Rows of one HA part sheet: [indicator, target, one value per header
 * year]. Returns null (with an "error" issue) when the sheet has no year
 * header. Rows above the first header carry no values.
 */
export function parseHaPartRows(partIdx: number, rows: Rows, ctx: SheetCtx): ParsedHaPart | null {
  const secMap = new Map<string, number>();
  const sections: string[] = [];
  const items: ParsedHaPart["items"] = [];
  const allYears = new Set<FiscalYear>();
  let years: FiscalYear[] = [];
  let currSecName =
    partIdx === 1 ? "II-1 การบริหารความเสี่ยง คุณภาพ และความปลอดภัย" : PART_NAMES[partIdx];
  let parentMetric: string | null = null;

  const issue = (level: ImportIssue["level"], row: number | undefined, message: string) =>
    ctx.issues.push({ level, fileName: ctx.fileName, sheetName: ctx.sheetName, row, message });
  const localSec = (name: string): number => {
    let idx = secMap.get(name);
    if (idx === undefined) {
      idx = sections.length;
      secMap.set(name, idx);
      sections.push(name);
    }
    return idx;
  };
  const squash = (s: string) => s.replace(/\s+/g, " ").trim();
  const valuesOf = (rest: Cell[]): Record<FiscalYear, Cell> =>
    Object.fromEntries(years.map((y, i): [FiscalYear, Cell] => [y, rest[i] ?? ""]));

  for (let r = 0; r < rows.length; r++) {
    const header = readHaHeader(rows, r);
    if (header) {
      for (const g of header.guessed) {
        issue("warning", r + 1, `หัวตาราง "${g.text}" อ่านปีไม่ได้ ถือเป็นปี ${g.year} (ต่อจากคอลัมน์ก่อนหน้า)`);
      }
      if (header.outOfOrder !== undefined) {
        // A repeated or out-of-order year could put values under the wrong
        // year: refuse the import until the header is fixed.
        issue(
          "error",
          r + 1,
          `หัวตาราง "${header.outOfOrder}" มีปีซ้ำหรือไม่เรียงจากน้อยไปมาก กรุณาแก้หัวคอลัมน์ปีในไฟล์ แล้วนำเข้าใหม่`,
        );
      }
      const changed =
        years.length > 0 &&
        (years.length !== header.years.length || years.some((y, i) => y !== header.years[i]));
      if (changed) {
        issue(
          "warning",
          r + 1,
          `หัวตารางแถวนี้ระบุปี ${formatYears(header.years)} ไม่ตรงกับหัวตารางก่อนหน้า (ปี ${formatYears(years)}) แถวถัดไปใช้ปีตามหัวตารางนี้`,
        );
      }
      years = header.years;
      for (const y of years) allYears.add(y);
      continue;
    }

    const width = years.length;
    const vals = rowVals(rows, r, HA_FIRST_COL + width);
    if (!vals.some((v) => v !== "")) continue;
    const c0 = String(vals[0]);
    const c1 = String(vals[1]);
    const rest = vals.slice(HA_FIRST_COL, HA_FIRST_COL + width);
    const hasData = rest.some((v) => v !== "");

    if (
      c0 === "ข้อมูล/ตัวชี้วัด" ||
      c0 === "ตัวชี้วัด" ||
      (c0 === "" &&
        (c1 === "ปีปัจจุบัน" || c1 === "เป้าหมายปีปัจจุบัน" || c1 === "เป้าหมาย" || c1 === "วันนอน"))
    ) {
      continue;
    }

    if (!hasData && c1 === "") {
      if (/^(I-\d+|II-\d+|III-\d+|\d+\s+ผลลัพธ์)/.test(c0)) {
        currSecName = squash(c0);
        parentMetric = null;
        continue;
      } else if (c0 && c0[0] !== "(" && c0[0] !== "-" && c0[0] !== "·") {
        parentMetric = squash(c0);
        continue;
      }
    }

    if (c0 === "" && c1 === "" && items.length > 0) {
      // continuation row: extra values of the previous item, e.g. "12 (3)"
      const prev = items[items.length - 1];
      const values = { ...prev.values };
      years.forEach((y, i) => {
        const add = rest[i];
        if (add === "") return;
        const old = values[y] ?? "";
        values[y] = old !== "" ? `${old} (${add})` : add;
      });
      prev.values = values;
      continue;
    }

    if (c0 === "" && c1 !== "" && items.length > 0) {
      const base = parentMetric || items[items.length - 1].name;
      items.push({
        secId: localSec(currSecName),
        name: `${base} (${c1})`,
        target: c1,
        values: valuesOf(rest),
      });
      continue;
    }

    if (!hasData && c1 !== "") {
      parentMetric = squash(c0);
      continue;
    }

    if (hasData) {
      const cleanC0 = squash(c0);
      let disp = cleanC0;
      if (
        (cleanC0.length <= 22 || cleanC0[0] === "-" || cleanC0[0] === "·") &&
        parentMetric &&
        !parentMetric.includes(cleanC0)
      ) {
        disp = `${parentMetric} › ${cleanC0}`;
      } else {
        parentMetric = cleanC0;
      }
      items.push({ secId: localSec(currSecName), name: disp, target: c1 || "-", values: valuesOf(rest) });
    }
  }

  if (allYears.size === 0) {
    issue(
      "error",
      undefined,
      "ไม่พบหัวตารางปีของชีต HA นี้ (เช่น ข้อมูล/ตัวชี้วัด | เป้าหมาย | ปี 2566 | … | ปี 2570) จึงไม่ได้นำเข้าชีตนี้",
    );
    return null;
  }
  // Every item holds every year of the sheet ("" = no value under its header).
  const partYears = [...allYears].sort();
  for (const it of items) {
    it.values = Object.fromEntries(partYears.map((y): [FiscalYear, Cell] => [y, it.values[y] ?? ""]));
  }
  return { partIdx, years: partYears, sections, items };
}

/** Whether a sheet looks like an HA part table (name "HA-Part n" or a year header in the first 15 rows). */
export function isHaSheet(sheetName: string, rows: Rows): boolean {
  if (/HA[\s_-]*Part\s*[1-4]/i.test(sheetName)) return true;
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    if (readHaHeader(rows, r)) return true;
  }
  return false;
}

/** Whether a sheet has Goal / Objective rows and K-rows (Goal-format KPI sheet). */
export function hasGoalKpiRows(rows: Rows): boolean {
  let hasG = false;
  let hasK = false;
  for (const row of rows) {
    const c0 = looseText(row?.[0]);
    if (/^(Goal|Gaol|O\d+\.)/i.test(c0)) hasG = true;
    if (KPI_CODE_RE.test(c0)) hasK = true;
    if (hasG && hasK) return true;
  }
  return false;
}

/** Whether a sheet is a strategy-format KPI sheet ("ยุทธศาสตร์ที่" rows, or a flat Q1..Q4 + สรุปผล table). */
export function hasStrategyRows(rows: Rows): boolean {
  if (rows.some((r) => looseText(r?.[0]).startsWith("ยุทธศาสตร์ที่"))) return true;
  const hasHeader = rows.slice(0, 10).some((r) => {
    if (!r) return false;
    const line = r.map(looseText).join("|");
    return line.includes("Q1") && line.includes("Q2") && line.includes("สรุปผล");
  });
  return hasHeader && !hasGoalKpiRows(rows);
}

function partLabel(partIdx: number): string {
  return (PART_NAMES[partIdx] || "").split(":")[0];
}

const NO_KPI_YEAR = "ไม่พบปีงบประมาณของชีตนี้ กรุณาใส่ปีในชื่อชีต เช่น ผลงาน ปี 2570";

/**
 * Routes every sheet to its parser like the HTML importer did: strategy
 * format -> a KPI year; HA table -> one HA part; Goal format -> a KPI
 * year. The year of a KPI sheet comes from its name, the Goal row or a
 * title row (none = "error" issue, sheet not used). Two sheets of the
 * same year: a strategy-format sheet wins over a Goal-format one,
 * otherwise the last sheet wins (both with a warning). The same for HA
 * parts. Issues from readUploadedFiles are not included; merge them
 * before previewImport (or use parseUploadedFiles).
 */
export function parseSheets(sheets: SheetGrid[]): ImportParseResult {
  const result: ImportParseResult = { kpiYears: [], haParts: [], issues: [], skippedSheets: [] };
  const issues = result.issues;
  const haByPart = new Map<number, { part: ParsedHaPart; sheetName: string; issues: ImportIssue[] }>();
  const kpiByYear = new Map<FiscalYear, { block: ParsedKpiYear; sheetName: string; issues: ImportIssue[] }>();

  const warn = (sh: SheetGrid, message: string) =>
    issues.push({ level: "warning", fileName: sh.fileName, sheetName: sh.sheetName, message });
  const skip = (sh: SheetGrid) =>
    result.skippedSheets.push({ fileName: sh.fileName, sheetName: sh.sheetName });

  const claimKpi = (sh: SheetGrid, block: ParsedKpiYear, sheetIssues: ImportIssue[]) => {
    const prev = kpiByYear.get(block.year);
    if (prev) {
      if (prev.block.format === "strategy" && block.format === "goal") {
        warn(
          sh,
          `พบ KPI ปี ${block.year} ซ้ำ ใช้ชีต "${prev.sheetName}" (รูปแบบยุทธศาสตร์) แทนชีตนี้ (รูปแบบ Goal)`,
        );
        skip(sh);
        return;
      }
      warn(sh, `พบ KPI ปี ${block.year} ซ้ำ ใช้ข้อมูลจากชีตนี้แทนชีต "${prev.sheetName}"`);
    }
    kpiByYear.set(block.year, { block, sheetName: sh.sheetName, issues: sheetIssues });
  };

  for (const sh of sheets) {
    const { rows, sheetName } = sh;
    if (!rows.length) {
      skip(sh);
      continue;
    }
    const sheetIssues: ImportIssue[] = [];
    const ctx: SheetCtx = { fileName: sh.fileName, sheetName, issues: sheetIssues };
    const yearError = () =>
      issues.push({ level: "error", fileName: sh.fileName, sheetName, message: NO_KPI_YEAR });

    if (hasStrategyRows(rows)) {
      const body = parseStrategyKpiSheet(rows, ctx);
      if (body.kpis.length === 0) {
        warn(sh, "ชีตนี้เป็นรูปแบบ KPI ยุทธศาสตร์ แต่ไม่พบแถวตัวชี้วัด (รหัส K)");
        skip(sh);
        continue;
      }
      const year = yearFromSheetName(sheetName) ?? yearFromTitleRows(rows);
      if (!year) {
        yearError();
        continue;
      }
      claimKpi(sh, { year, format: "strategy", ...body }, sheetIssues);
    } else if (isHaSheet(sheetName, rows)) {
      const partIdx = detectHaPartIdx(sheetName, rows);
      const parsed = parseHaPartRows(partIdx, rows, ctx);
      if (!parsed) {
        // The "no year header" error is in sheetIssues.
        issues.push(...sheetIssues);
        continue;
      }
      if (parsed.items.length === 0) {
        warn(sh, "ชีตนี้เป็นรูปแบบตาราง HA แต่ไม่พบรายการตัวชี้วัด");
        skip(sh);
        continue;
      }
      const prev = haByPart.get(partIdx);
      if (prev) {
        warn(sh, `พบ มาตรฐาน HA ${partLabel(partIdx)} ซ้ำ ใช้ข้อมูลจากชีตนี้แทนชีต "${prev.sheetName}"`);
      }
      haByPart.set(partIdx, { part: parsed, sheetName, issues: sheetIssues });
    } else if (hasGoalKpiRows(rows)) {
      const { detectedYear, ...body } = parseGoalKpiSheet(rows, ctx);
      if (body.kpis.length === 0) {
        skip(sh);
        continue;
      }
      const year = yearFromSheetName(sheetName) ?? (detectedYear || null) ?? yearFromTitleRows(rows);
      if (!year) {
        yearError();
        continue;
      }
      claimKpi(sh, { year, format: "goal", ...body }, sheetIssues);
    } else {
      skip(sh);
    }
  }

  for (const b of kpiByYear.values()) issues.push(...b.issues);
  for (const b of haByPart.values()) issues.push(...b.issues);
  result.kpiYears = [...kpiByYear.values()]
    .map((b) => b.block)
    .sort((a, b) => Number(a.year) - Number(b.year));
  result.haParts = [...haByPart.values()].map((b) => b.part).sort((a, b) => a.partIdx - b.partIdx);

  const nothing = result.kpiYears.length === 0 && result.haParts.length === 0;
  if (nothing && sheets.length > 0 && !issues.some((i) => i.level === "error")) {
    issues.push({
      level: "error",
      fileName: [...new Set(sheets.map((s) => s.fileName))].join(", "),
      message:
        "ไม่พบข้อมูลที่ตรงรูปแบบ: ต้องเป็นตาราง KPI ยุทธศาสตร์ (Q1–Q4, สรุปผล) หรือตารางมาตรฐาน HA (มีหัวตาราง ปี 25xx)",
    });
  }
  return result;
}
