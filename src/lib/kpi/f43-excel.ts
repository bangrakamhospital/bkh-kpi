import "server-only";

import ExcelJS from "exceljs";

import type { F43RecordList } from "@/lib/kpi/f43-types";
import { toThaiDate } from "@/lib/kpi/screening-excel";

/**
 * Excel of the record list of one failing /f43 check (server-side only).
 * Sheet "รายการที่ต้องแก้": the same columns as the dialog (HN, date,
 * VN/AN, unit, item, offending value) — no name / CID / address / phone.
 * Sheet "ข้อมูล": file, check, range, unit, count, where to fix.
 * Values are plain (never formulas): text from HOSxP is written as a
 * string cell, so it cannot become an Excel formula.
 */

function displayWidth(text: string): number {
  return text.replace(/[ัิ-ฺ็-๎]/g, "").length;
}

function fitColumns(ws: ExcelJS.Worksheet, tableRowCount: number): void {
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1, xSplit: 0 }];
  ws.columns.forEach((col, i) => {
    let max = 0;
    for (let r = 1; r <= tableRowCount; r++) {
      const v = ws.getRow(r).getCell(i + 1).value;
      const text = v === null || v === undefined ? "" : typeof v === "number" ? v.toLocaleString("en-US") : String(v);
      max = Math.max(max, displayWidth(text));
    }
    col.width = Math.min(Math.max(max + 2, 6), 60);
  });
}

export async function buildF43RecordsWorkbook(data: F43RecordList): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "bkh-kpi";
  wb.created = new Date();
  const c = data.columns;

  const headers: string[] = ["ลำดับ"];
  if (c.hn) headers.push("HN");
  if (c.date) headers.push(c.date);
  if (c.ref) headers.push(c.ref);
  if (c.unit) headers.push("หน่วยบริการ");
  if (c.item) headers.push(c.item);
  if (c.value) headers.push(c.value);

  const list = wb.addWorksheet("รายการที่ต้องแก้");
  list.addRow(headers);
  data.rows.forEach((r, i) => {
    const row: (string | number)[] = [i + 1];
    if (c.hn) row.push(r.hn ?? "");
    if (c.date) row.push(toThaiDate(r.date));
    if (c.ref) row.push(r.ref ?? "");
    if (c.unit) row.push(r.unit ?? "");
    if (c.item) row.push(r.item ?? "");
    if (c.value) row.push(r.value ?? "");
    list.addRow(row);
  });
  // HN / VN / AN are written as strings (leading zeros kept); only the ordinal is a number.
  list.getColumn(1).numFmt = "#,##0";
  fitColumns(list, list.rowCount);

  const info = wb.addWorksheet("ข้อมูล");
  const group = data.file.group === "fdh" ? "FDH OP" : "HDC";
  info.addRow(["หัวข้อ", "รายละเอียด"]);
  info.addRow(["แฟ้ม", `${group} ${data.file.label} — ${data.file.name}`]);
  info.addRow(["รายการตรวจ", data.check.label]);
  info.addRow(["ระดับ", data.check.severity === "error" ? "ร้ายแรง" : "เตือน"]);
  info.addRow(["ตรวจอะไร", data.check.what]);
  info.addRow(["วิธีแก้ (HOSxP)", data.check.fix]);
  info.addRow(["ช่วงวันที่", `${toThaiDate(data.range.from)} – ${toThaiDate(data.range.to)}`]);
  info.addRow(["หน่วยบริการ", data.unitName]);
  info.addRow(["จำนวนที่ผิด (รายการ)", data.total]);
  info.addRow(["จำนวนในไฟล์ (รายการ)", data.rows.length]);
  if (data.truncated) {
    info.addRow(["หมายเหตุ", `แสดง ${data.limit.toLocaleString("en-US")} รายการแรกจาก ${data.total.toLocaleString("en-US")} รายการ`]);
  }
  info.addRow(["แหล่งข้อมูล", "HOSxP ตรวจก่อนส่งออก 43 แฟ้ม — ข้อมูลระบุตัวบุคคล (HN) ใช้เพื่อแก้ไขข้อมูลเท่านั้น ห้ามเผยแพร่"]);
  fitColumns(info, info.rowCount);

  return Buffer.from(await wb.xlsx.writeBuffer());
}
