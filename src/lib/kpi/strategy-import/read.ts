import "server-only";

import ExcelJS from "exceljs";

import type { ImportIssue, SheetGrid } from "@/lib/kpi/strategy-import-types";
import type { Cell } from "@/lib/kpi/strategy-types";

/**
 * Reads uploaded strategy / HA files (.xlsx via exceljs, .csv as text)
 * into plain grids of cleaned cells. Never throws for user input: every
 * problem becomes an ImportIssue and the file / sheet is skipped. No
 * formulas are evaluated (cached results only) and nothing is fetched.
 */

/** At most this many files per upload. */
export const MAX_FILES = 5;
/** At most this many bytes per file (5 MB). */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
/** At most this many worksheets per workbook. */
export const MAX_SHEETS = 20;
/** At most this many rows (last used row) per sheet. */
export const MAX_ROWS_PER_SHEET = 5000;
/** Only the first MAX_COLS columns (A..P) are read; the parsers never use more. */
export const MAX_COLS = 16;

/** One uploaded file as raw bytes. */
export interface UploadedFile {
  name: string;
  bytes: Uint8Array;
}

/**
 * Normalises one cell exactly like the former HTML page (cleanCellVal):
 * empty -> "", numbers rounded to 2 decimals, numeric text -> number,
 * other text trimmed with non-breaking spaces replaced.
 */
export function cleanCellVal(v: unknown): Cell {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "";
    return Number.isInteger(v) ? v : Math.round(v * 100) / 100;
  }
  const s = String(v).replace(/ /g, " ").trim();
  if (!s) return "";
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = parseFloat(s);
    return Number.isInteger(n) ? n : Math.round(n * 100) / 100;
  }
  return s;
}

/** RFC-4180 CSV parser (quoted fields, "" escapes, multiline cells, leading BOM). */
export function parseCsvRows(text: string): Cell[][] {
  const clean = text.replace(/^﻿/, "");
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cleanCellVal(cur));
      cur = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cleanCellVal(cur));
      rows.push(row);
      row = [];
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur !== "" || row.length > 0) {
    row.push(cleanCellVal(cur));
    rows.push(row);
  }
  return rows;
}

/** Drops trailing "" cells of a row and keeps at most MAX_COLS columns. */
function trimRow(row: Cell[]): Cell[] {
  let end = Math.min(row.length, MAX_COLS);
  while (end > 0 && row[end - 1] === "") end--;
  return row.slice(0, end);
}

/** Drops trailing empty rows. */
function trimRows(rows: Cell[][]): Cell[][] {
  let end = rows.length;
  while (end > 0 && rows[end - 1].length === 0) end--;
  return rows.slice(0, end);
}

function extOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

/** Decodes CSV bytes: UTF-16LE (BOM) or UTF-8; falls back to Thai Windows-874 when not valid UTF-8. */
function decodeCsv(bytes: Uint8Array): { text: string; legacy: boolean } {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder("utf-16le").decode(bytes.subarray(2)), legacy: false };
  }
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), legacy: false };
  } catch {
    try {
      return { text: new TextDecoder("windows-874").decode(bytes), legacy: true };
    } catch {
      return { text: new TextDecoder("utf-8").decode(bytes), legacy: false };
    }
  }
}

function readCsv(file: UploadedFile, issues: ImportIssue[]): SheetGrid[] {
  const { text, legacy } = decodeCsv(file.bytes);
  if (legacy) {
    issues.push({
      level: "warning",
      fileName: file.name,
      message: "ไฟล์ CSV ไม่ใช่ UTF-8 ระบบอ่านเป็นภาษาไทยแบบ Windows (TIS-620) โปรดตรวจตัวอักษรในตัวอย่าง",
    });
  }
  const rows = trimRows(parseCsvRows(text).map(trimRow));
  if (rows.length > MAX_ROWS_PER_SHEET) {
    issues.push({
      level: "error",
      fileName: file.name,
      message: `ไฟล์มี ${rows.length.toLocaleString("en-US")} แถว เกินที่รับได้ (${MAX_ROWS_PER_SHEET.toLocaleString("en-US")} แถว)`,
    });
    return [];
  }
  return [{ fileName: file.name, sheetName: file.name, rows }];
}

/** Plain value of one exceljs cell; non-master cells of a merge read as "" (like SheetJS sheet_to_json). */
function excelCellValue(cell: ExcelJS.Cell): unknown {
  if (cell.isMerged && cell.master && cell.master.address !== cell.address) return "";
  return plainValue(cell.value);
}

function plainValue(v: ExcelJS.CellValue | ExcelJS.CellFormulaValue["result"]): unknown {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  }
  if (typeof v !== "object") return v;
  if ("error" in v) return "";
  if ("richText" in v) return v.richText.map((t) => t.text).join("");
  if ("formula" in v || "sharedFormula" in v) return plainValue(v.result);
  if ("text" in v) {
    const t: unknown = v.text;
    if (t && typeof t === "object" && "richText" in t) {
      return plainValue(t as ExcelJS.CellRichTextValue);
    }
    return typeof t === "string" ? t : "";
  }
  return "";
}

function readWorksheet(
  ws: ExcelJS.Worksheet,
  fileName: string,
  issues: ImportIssue[],
): SheetGrid | null {
  const rows: Cell[][] = [];
  let tooMany = false;
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (tooMany) return;
    const vals: Cell[] = [];
    for (let c = 1; c <= MAX_COLS; c++) vals.push(cleanCellVal(excelCellValue(row.getCell(c))));
    const trimmed = trimRow(vals);
    if (trimmed.length === 0) return;
    if (rowNumber > MAX_ROWS_PER_SHEET) {
      tooMany = true;
      return;
    }
    while (rows.length < rowNumber - 1) rows.push([]);
    rows[rowNumber - 1] = trimmed;
  });
  if (tooMany) {
    issues.push({
      level: "error",
      fileName,
      sheetName: ws.name,
      message: `ชีตมีข้อมูลเกิน ${MAX_ROWS_PER_SHEET.toLocaleString("en-US")} แถว ไม่ได้อ่านชีตนี้`,
    });
    return null;
  }
  return { fileName, sheetName: ws.name, rows: trimRows(rows) };
}

async function readXlsx(file: UploadedFile, issues: ImportIssue[]): Promise<SheetGrid[]> {
  const wb = new ExcelJS.Workbook();
  try {
    const buf = Buffer.from(file.bytes.buffer, file.bytes.byteOffset, file.bytes.byteLength);
    await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
  } catch {
    issues.push({
      level: "error",
      fileName: file.name,
      message: "เปิดไฟล์ Excel ไม่ได้ (ไฟล์อาจเสียหายหรือไม่ใช่ .xlsx)",
    });
    return [];
  }
  if (wb.worksheets.length > MAX_SHEETS) {
    issues.push({
      level: "error",
      fileName: file.name,
      message: `ไฟล์มี ${wb.worksheets.length} ชีต เกินที่รับได้ (${MAX_SHEETS} ชีต)`,
    });
    return [];
  }
  const sheets: SheetGrid[] = [];
  for (const ws of wb.worksheets) {
    try {
      const grid = readWorksheet(ws, file.name, issues);
      if (grid) sheets.push(grid);
    } catch {
      issues.push({
        level: "error",
        fileName: file.name,
        sheetName: ws.name,
        message: "อ่านชีตนี้ไม่ได้",
      });
    }
  }
  return sheets;
}

/**
 * Reads uploaded files into sheet grids. Accepts .xlsx (every worksheet)
 * and .csv (one grid named after the file). Over-limit or unreadable
 * files / sheets are skipped with an "error" issue; never throws.
 */
export async function readUploadedFiles(
  files: UploadedFile[],
): Promise<{ sheets: SheetGrid[]; issues: ImportIssue[] }> {
  const issues: ImportIssue[] = [];
  const sheets: SheetGrid[] = [];

  if (files.length > MAX_FILES) {
    issues.push({
      level: "error",
      fileName: files.slice(MAX_FILES).map((f) => f.name).join(", "),
      message: `อัปโหลดได้ครั้งละไม่เกิน ${MAX_FILES} ไฟล์ ไฟล์ที่เกินไม่ได้อ่าน`,
    });
  }

  for (const file of files.slice(0, MAX_FILES)) {
    const ext = extOf(file.name);
    if (file.bytes.byteLength > MAX_FILE_BYTES) {
      issues.push({
        level: "error",
        fileName: file.name,
        message: `ไฟล์ใหญ่เกิน ${MAX_FILE_BYTES / 1024 / 1024} MB`,
      });
      continue;
    }
    if (ext === "csv") {
      sheets.push(...readCsv(file, issues));
    } else if (ext === "xlsx") {
      sheets.push(...(await readXlsx(file, issues)));
    } else if (ext === "xls") {
      issues.push({
        level: "error",
        fileName: file.name,
        message: "ไม่รองรับไฟล์ .xls แบบเก่า กรุณาบันทึกเป็น .xlsx หรือ .csv",
      });
    } else {
      issues.push({
        level: "error",
        fileName: file.name,
        message: "รองรับเฉพาะไฟล์ .xlsx หรือ .csv",
      });
    }
  }
  return { sheets, issues };
}
