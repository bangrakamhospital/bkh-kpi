import "server-only";

import { PART_NAMES } from "@/lib/kpi/sources/strategy-static";
import type {
  ImportIssue,
  ImportParseResult,
  KpiSummaryRow,
  ParsedHaPart,
  ParsedKpi2568,
  ParsedKpi2569,
  SheetGrid,
} from "@/lib/kpi/strategy-import-types";
import type { Cell, Kpi } from "@/lib/kpi/strategy-types";

import { cleanCellVal } from "./read";

/**
 * Parsers for the hospital's strategy / HA sheets, ported from the former
 * standalone HTML dashboard (parseStratKpi2569Sheet, parseGoalKpiSheet,
 * parseHaPartRows and the routing of processUploadedFiles). Pure
 * functions over SheetGrid; sheet names are only used for routing and
 * messages.
 */

type Rows = Cell[][];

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

/** Short group label of a 2569 strategy (first two words), as in strategy-static.ts. */
export function strategyShort(name: string | undefined): string {
  return (name || "").split(" ").slice(0, 2).join(" ");
}

/** Short group label of a 2568 goal ("Goal 1"), as in strategy-static.ts. */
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

/** KPI sheet of 2569 in strategy format ("ยุทธศาสตร์ที่ ..." rows, K-rows, summary table). */
export function parseStratKpi2569Sheet(rows: Rows, ctx: SheetCtx): ParsedKpi2569 {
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
  return { strat69: strats, kpis, summary, haLinks };
}

/** KPI sheet in Goal format (Goal / O-rows / K-rows / "-" sub-rows, summary table). Used for 2568. */
export function parseGoalKpiSheet(
  rows: Rows,
  ctx: SheetCtx,
): ParsedKpi2568 & { detectedYear: string } {
  const goals: string[] = [];
  const goalMap = new Map<string, number>();
  const objs: string[] = [];
  const objMap = new Map<string, number>();
  const kpis: Kpi[] = [];
  const summary: KpiSummaryRow[] = [];
  let currG = 0;
  let currO = -1;
  let inSum = false;
  let detectedYear = "";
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
      if (c1 === "2568" || c1 === "2569") detectedYear = c1;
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
  return { goals68: goals, kpis, summary, detectedYear };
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

type Years = [Cell, Cell, Cell, Cell, Cell];

/** Rows of one HA part sheet: [indicator, target, 2565..2569]. */
export function parseHaPartRows(partIdx: number, rows: Rows): ParsedHaPart {
  const secMap = new Map<string, number>();
  const sections: string[] = [];
  const items: ParsedHaPart["items"] = [];
  let currSecName =
    partIdx === 1 ? "II-1 การบริหารความเสี่ยง คุณภาพ และความปลอดภัย" : PART_NAMES[partIdx];
  let parentMetric: string | null = null;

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

  for (let r = 0; r < rows.length; r++) {
    const vals = rowVals(rows, r, 7);
    if (!vals.some((v) => v !== "")) continue;
    const c0 = String(vals[0]);
    const c1 = String(vals[1]);
    const rest = vals.slice(2, 7) as Years;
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
      const years = [...prev.years] as Years;
      for (let yi = 0; yi < 5; yi++) {
        if (rest[yi] !== "") years[yi] = years[yi] !== "" ? `${years[yi]} (${rest[yi]})` : rest[yi];
      }
      prev.years = years;
      continue;
    }

    if (c0 === "" && c1 !== "" && items.length > 0) {
      const base = parentMetric || items[items.length - 1].name;
      items.push({ secId: localSec(currSecName), name: `${base} (${c1})`, target: c1, years: rest });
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
      items.push({ secId: localSec(currSecName), name: disp, target: c1 || "-", years: rest });
    }
  }
  return { partIdx, sections, items };
}

/** Whether a sheet looks like an HA part table (name "HA-Part n" or a header with ตัวชี้วัด + 2565..2567). */
export function isHaSheet(sheetName: string, rows: Rows): boolean {
  if (/HA[\s_-]*Part\s*[1-4]/i.test(sheetName)) return true;
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const joined = (rows[r] || []).map((v) => String(v || "")).join(" ");
    if (
      joined.includes("ตัวชี้วัด") &&
      (joined.includes("2565") || joined.includes("2566") || joined.includes("2567"))
    ) {
      return true;
    }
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

/** Whether a sheet is the strategy-format 2569 KPI sheet ("ยุทธศาสตร์ที่" rows, or a flat Q1..Q4 + สรุปผล table). */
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

/**
 * Routes every sheet to its parser like the HTML importer did: strategy
 * format -> KPI 2569; HA table -> one HA part; Goal format -> KPI 2568
 * (a Goal-format 2569 sheet is skipped when the batch also has a
 * strategy-format sheet). When a block appears twice, the last sheet wins
 * (with a warning). Issues from readUploadedFiles are not included; merge
 * them before previewImport (or use parseUploadedFiles).
 */
export function parseSheets(sheets: SheetGrid[]): ImportParseResult {
  const result: ImportParseResult = { haParts: [], issues: [], skippedSheets: [] };
  const issues = result.issues;
  const haByPart = new Map<number, ParsedHaPart>();
  /** Block key -> the sheet that supplied it and that sheet's row issues (last sheet wins). */
  const blocks = new Map<string, { sheetName: string; issues: ImportIssue[] }>();
  const batchHasStrat69 = sheets.some((s) => hasStrategyRows(s.rows));

  const warn = (sh: SheetGrid, message: string) =>
    issues.push({ level: "warning", fileName: sh.fileName, sheetName: sh.sheetName, message });
  const skip = (sh: SheetGrid) =>
    result.skippedSheets.push({ fileName: sh.fileName, sheetName: sh.sheetName });
  const claim = (sh: SheetGrid, block: string, label: string, sheetIssues: ImportIssue[] = []) => {
    const prev = blocks.get(block);
    if (prev) warn(sh, `พบ ${label} ซ้ำ ใช้ข้อมูลจากชีตนี้แทนชีต "${prev.sheetName}"`);
    blocks.set(block, { sheetName: sh.sheetName, issues: sheetIssues });
  };

  for (const sh of sheets) {
    const { rows, sheetName } = sh;
    const ctx: SheetCtx = { fileName: sh.fileName, sheetName, issues };
    if (!rows.length) {
      skip(sh);
      continue;
    }

    if (hasStrategyRows(rows)) {
      const sheetIssues: ImportIssue[] = [];
      const parsed = parseStratKpi2569Sheet(rows, { ...ctx, issues: sheetIssues });
      if (parsed.kpis.length > 0) {
        claim(sh, "kpi2569", "KPI ปี 2569", sheetIssues);
        result.kpi2569 = parsed;
      } else {
        warn(sh, "ชีตนี้เป็นรูปแบบ KPI ปี 2569 แต่ไม่พบแถวตัวชี้วัด (รหัส K)");
        skip(sh);
      }
    } else if (isHaSheet(sheetName, rows)) {
      const partIdx = detectHaPartIdx(sheetName, rows);
      const parsed = parseHaPartRows(partIdx, rows);
      if (parsed.items.length > 0) {
        claim(sh, `ha${partIdx}`, `มาตรฐาน HA ${partLabel(partIdx)}`);
        haByPart.set(partIdx, parsed);
      } else {
        warn(sh, "ชีตนี้เป็นรูปแบบตาราง HA แต่ไม่พบรายการตัวชี้วัด");
        skip(sh);
      }
    } else if (hasGoalKpiRows(rows)) {
      const sheetIssues: ImportIssue[] = [];
      const parsed = parseGoalKpiSheet(rows, { ...ctx, issues: sheetIssues });
      const is2569 = sheetName.includes("2569") || parsed.detectedYear === "2569";
      if (is2569 && batchHasStrat69) {
        // Goal-format 2569 draft; the strategy-format 2569 sheet in this batch is authoritative.
        skip(sh);
        continue;
      }
      if (parsed.kpis.length > 0) {
        if (is2569) {
          sheetIssues.unshift({
            level: "warning",
            fileName: sh.fileName,
            sheetName,
            message: "ชีตนี้ดูเป็นของปี 2569 แต่เป็นรูปแบบ Goal ระบบจะนำไปแทนข้อมูล KPI ปี 2568 โปรดตรวจสอบ",
          });
        }
        claim(sh, "kpi2568", "KPI ปี 2568", sheetIssues);
        const { goals68, kpis, summary } = parsed;
        result.kpi2568 = { goals68, kpis, summary };
      } else {
        skip(sh);
      }
    } else {
      skip(sh);
    }
  }

  for (const b of blocks.values()) issues.push(...b.issues);
  result.haParts = [...haByPart.values()].sort((a, b) => a.partIdx - b.partIdx);

  if (!result.kpi2569 && !result.kpi2568 && result.haParts.length === 0 && sheets.length > 0) {
    issues.push({
      level: "error",
      fileName: [...new Set(sheets.map((s) => s.fileName))].join(", "),
      message:
        "ไม่พบข้อมูลที่ตรงรูปแบบ: ต้องเป็นตาราง KPI ยุทธศาสตร์ (Q1–Q4, สรุปผล) หรือตารางมาตรฐาน HA (ปี 2565–2569)",
    });
  }
  return result;
}
