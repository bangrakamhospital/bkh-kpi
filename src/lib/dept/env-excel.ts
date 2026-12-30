import "server-only";

import ExcelJS from "exceljs";

import { periodLabel } from "@/components/dept/period";
import { formatThaiDate } from "@/components/kpi/format";
import { isOutOfRange, meterUsage, normalRangeText, pumpRunHours, scheduleText } from "./env-calc";
import {
  EQUIPMENT,
  METERS,
  PUMPS,
  QUALITY_SLOTS,
  type EnvFormData,
  type EnvParam,
  type EnvRecord,
  type EnvRecordWithNames,
  type PriorMeterReadings,
} from "./env-types";
import type { EnvWaterView } from "./env-view";

/**
 * Excel of /dept/env (section water) for one period, server-side only,
 * built from the same records / view as the page. Staff names (ผู้บันทึก,
 * ผู้แก้ไขล่าสุด, ผู้ควบคุม) and the problems text are written only when
 * the caller has an approved login (`records` carry names); anonymous
 * files hold values and aggregates only. Every value is a plain cell
 * (never a formula): free text is a string cell.
 */

type Cell = string | number | null;

export interface EnvExcelInput {
  view: EnvWaterView;
  params: EnvParam[];
  /** With names (login) or without. */
  records: (EnvRecord | EnvRecordWithNames)[];
  priorMeters: PriorMeterReadings;
  withNames: boolean;
  generatedAt: Date;
}

const HEADER_FILL = "FF115E59";
const GREY = "FF666666";
const RED = "FFB91C1C";
const BORDER = { style: "thin" as const, color: { argb: "FFD4D4D8" } };

const stampFmt = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function sheet(wb: ExcelJS.Workbook, name: string, title: string, period: string, generatedAt: Date, note: string) {
  const ws = wb.addWorksheet(name);
  ws.addRow([`สิ่งแวดล้อม — ${title}`]).font = { bold: true, size: 14 };
  ws.addRow([`ช่วงเวลา: ${period} · ออกรายงานเมื่อ ${stampFmt.format(generatedAt)}`]).font = {
    italic: true,
    color: { argb: GREY },
  };
  ws.addRow([note]).font = { color: { argb: GREY } };
  ws.addRow([]);
  return ws;
}

/** Header + rows; `red(r, c)` marks out-of-range cells. */
function table(ws: ExcelJS.Worksheet, headers: string[], rows: Cell[][], red?: (r: number, c: number) => boolean) {
  const h = ws.addRow(headers);
  h.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  rows.forEach((values, r) => {
    const row = ws.addRow(values);
    headers.forEach((_, c) => {
      const cell = row.getCell(c + 1);
      cell.border = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
      if (red?.(r, c)) cell.font = { bold: true, color: { argb: RED } };
    });
  });
  headers.forEach((text, i) => {
    const longest = Math.max(text.length, ...rows.map((r) => String(r[i] ?? "").length));
    ws.getColumn(i + 1).width = Math.min(Math.max(longest + 2, 8), 50);
  });
}

const dayText = (d: string) => formatThaiDate(d);
const v = (n: number | null | undefined): Cell => (n === null || n === undefined ? null : n);

function staff(r: EnvRecord | EnvRecordWithNames | undefined, withNames: boolean): Cell[] {
  if (!withNames) return [];
  const n = r as EnvRecordWithNames | undefined;
  return [n?.createdByName ?? null, n?.enteredByName ?? null, n?.verifiedByName ?? null];
}
const STAFF_HEADERS = ["ผู้บันทึก", "ผู้แก้ไขล่าสุด", "ผู้ควบคุม (ยืนยัน)"];

function forms<F extends keyof EnvFormData>(records: (EnvRecord | EnvRecordWithNames)[], form: F) {
  return records
    .filter((r) => r.form === form)
    .map((r) => ({ rec: r, day: r.day, data: r.data as EnvFormData[F] }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

export async function buildEnvWorkbook(input: EnvExcelInput): Promise<Buffer> {
  const { view, params, records, priorMeters, withNames, generatedAt } = input;
  const wb = new ExcelJS.Workbook();
  wb.creator = "bkh-kpi";
  wb.created = generatedAt;
  const label = periodLabel(view.period);
  const namesNote = withNames ? "" : " · ชื่อเจ้าหน้าที่และข้อความปัญหาแสดงเฉพาะผู้เข้าสู่ระบบ";

  // 1. summary
  const s = sheet(wb, "สรุป", "สรุประบบประปาและบำบัดน้ำเสีย", label, generatedAt, `ข้อมูลกรอกโดยเจ้าหน้าที่ประปา${namesNote}`);
  table(
    s,
    ["พารามิเตอร์", "ช่วงปกติ", "ตาราง", "จำนวนค่า", "นอกช่วงปกติ", "ต่ำสุด", "สูงสุด", "เฉลี่ย", "วันที่มีค่า / วันตามตาราง"],
    view.quality.map((q) => [
      q.param.label,
      normalRangeText(q.param),
      scheduleText(q.param),
      q.readings,
      q.outOfRange,
      v(q.stats?.min),
      v(q.stats?.max),
      v(q.stats?.avg),
      `${q.daysWithReading} / ${q.expectedDays}`,
    ]),
    (r, c) => c === 4 && view.quality[r].outOfRange > 0,
  );
  s.addRow([]);
  const w = view.wastewater;
  table(s, ["รายการ", "ค่า", "หน่วย"], [
    ["วันที่บันทึกระบบบำบัด", w.days, "วัน"],
    ["ไฟฟ้าระบบบำบัดน้ำเสีย", w.electricity, "หน่วย (kWh)"],
    ["น้ำใช้ทุกกิจกรรม", w.waterUsed, "ลบ.ม."],
    ["น้ำเสียเข้าระบบบำบัด", w.wastewaterIn, "ลบ.ม."],
    ["ตะกอนส่วนเกินที่นำไปกำจัด", w.sludge, "ลบ.ม."],
    ["วันที่ระบายน้ำทิ้ง / ไม่ระบาย", `${w.dischargeDays} / ${w.noDischargeDays}`, "วัน"],
    ...METERS.map((m): Cell[] => [`น้ำประปาใช้ ${m.label}`, view.meters.totals[m.key], "หน่วย (ลบ.ม.)"]),
    ["น้ำประปาใช้ รวม 3 มาตร", view.meters.total, "หน่วย (ลบ.ม.)"],
    ...PUMPS.map((p): Cell[] => [`ชั่วโมงทำงาน ${p.label}`, view.pumps.hours[p.key], "ชั่วโมง"]),
  ]);
  s.addRow([]);
  table(
    s,
    ["อุปกรณ์", "ปกติ (วัน)", "ผิดปกติ (วัน)"],
    w.equipment.map((e) => [e.label, e.normalDays, e.abnormalDays]),
    (r, c) => c === 2 && w.equipment[r].abnormalDays > 0,
  );

  // 2. water quality per day
  const quality = forms(records, "quality");
  const qCols = params.flatMap((p) =>
    Array.from({ length: p.readingsPerDay }, (_, slot) => ({ p, slot })),
  );
  const qRows = quality.map(({ rec, day, data }) => [
    dayText(day),
    ...qCols.map(({ p, slot }) => v(data.readings[p.code]?.[slot])),
    data.note || null,
    ...staff(rec, withNames),
  ]);
  const q = sheet(wb, "คุณภาพน้ำ", "คุณภาพน้ำรายวัน", label, generatedAt, "ตัวหนาสีแดง = นอกช่วงปกติ" + namesNote);
  table(
    q,
    [
      "วันที่",
      ...qCols.map(({ p, slot }) =>
        `${p.label}${p.readingsPerDay > 1 ? ` ${QUALITY_SLOTS[slot]}` : ""} (${normalRangeText(p)})`,
      ),
      "หมายเหตุ",
      ...(withNames ? STAFF_HEADERS : []),
    ],
    qRows,
    (r, c) => {
      const col = qCols[c - 1];
      if (!col) return false;
      return isOutOfRange(col.p, quality[r].data.readings[col.p.code]?.[col.slot] ?? null);
    },
  );

  // 3. wastewater log
  const ww = forms(records, "wastewater");
  const wsW = sheet(wb, "ระบบบำบัดน้ำเสีย", "สถิติและข้อมูลที่เก็บจากแหล่งกำเนิดมลพิษ (รายวัน)", label, generatedAt, "ตัวหนาสีแดง = อุปกรณ์ผิดปกติ" + namesNote);
  const status = (s: string | null | undefined) => (s === "normal" ? "ปกติ" : s === "abnormal" ? "ผิดปกติ" : null);
  table(
    wsW,
    [
      "วันที่",
      "ไฟฟ้า (หน่วย)",
      "น้ำใช้ (ลบ.ม.)",
      "น้ำเสียเข้าระบบ (ลบ.ม.)",
      "ระบายน้ำทิ้ง",
      "สารเคมี/สารชีวภาพ",
      ...EQUIPMENT.map((e) => e.label),
      "อุปกรณ์อื่นๆ (ระบุ)",
      "ตะกอนส่วนเกิน (ลบ.ม.)",
      ...(withNames ? ["ปัญหาอุปสรรคและแนวทางแก้ไข", ...STAFF_HEADERS] : []),
    ],
    ww.map(({ rec, day, data }) => [
      dayText(day),
      v(data.electricity),
      v(data.waterUsed),
      v(data.wastewaterIn),
      data.discharge === "yes" ? "ระบาย" : data.discharge === "no" ? "ไม่ระบาย" : null,
      data.chemicals.map((c) => `${c.name}${c.amount !== null ? ` ${c.amount}` : ""}${c.unit ? ` ${c.unit}` : ""}`).join(", ") || null,
      ...EQUIPMENT.map((e) => status(data.equipment[e.key])),
      data.otherEquipment || null,
      v(data.sludge),
      ...(withNames ? [data.problems || null, ...staff(rec, true)] : []),
    ]),
    (r, c) => c >= 6 && c < 6 + EQUIPMENT.length && ww[r].data.equipment[EQUIPMENT[c - 6].key] === "abnormal",
  );

  // 4. meters
  const meters = forms(records, "meter");
  const usage = meterUsage(meters, priorMeters);
  const usageOf = (day: string, key: string) => usage.find((u) => u.day === day && u.meter === key);
  const flagText = (f: string | null | undefined) =>
    f === "reset" ? "มาตรเริ่มใหม่" : f === "decrease" ? "น้อยกว่าครั้งก่อน (ไม่นับ)" : f === "first" ? "ไม่มีค่าก่อนหน้า" : null;
  const wsM = sheet(wb, "มาตรวัดน้ำ", "มาตรวัดน้ำประปารายวัน", label, generatedAt, "หน่วยที่ใช้ = เลขมาตร − เลขมาตรครั้งก่อน" + namesNote);
  table(
    wsM,
    [
      "วันที่",
      ...METERS.flatMap((m) => [`${m.label} เลขมาตร`, `${m.label} หน่วยที่ใช้`, `${m.label} หมายเหตุ`]),
      "รวมหน่วย",
      ...(withNames ? STAFF_HEADERS : []),
    ],
    meters.map(({ rec, day, data }) => {
      const cells = METERS.flatMap((m) => {
        const u = usageOf(day, m.key);
        const span = u && u.units !== null && u.spanDays > 1 ? `รวม ${u.spanDays} วัน` : null;
        return [v(data.readings[m.key]), v(u?.units), flagText(u?.flag) ?? span];
      });
      const total = METERS.reduce((t, m) => t + (usageOf(day, m.key)?.units ?? 0), 0);
      return [dayText(day), ...cells, Math.round(total * 1000) / 1000, ...staff(rec, withNames)];
    }),
  );

  // 5. pumps
  const pumps = forms(records, "pump");
  const wsP = sheet(wb, "เครื่องสูบน้ำ", "บันทึกการทำงานเครื่องสูบน้ำ", label, generatedAt, "ชั่วโมงทำงาน = เวลาปิด − เวลาเปิด (ปิดหลังเที่ยงคืนนับต่อ)" + namesNote);
  table(
    wsP,
    [
      "วันที่",
      ...PUMPS.flatMap((p) => [`${p.label} เปิด`, "ปิด", "ชั่วโมง", "เฟส 1 (V)", "เฟส 2 (V)", "เฟส 3 (V)"]),
      ...(withNames ? STAFF_HEADERS : []),
    ],
    pumps.map(({ rec, day, data }) => [
      dayText(day),
      ...PUMPS.flatMap((p) => {
        const e = data.pumps[p.key];
        return [e.on, e.off, v(pumpRunHours(e.on, e.off)), v(e.v1), v(e.v2), v(e.v3)];
      }),
      ...staff(rec, withNames),
    ]),
  );

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** ASCII file name: env-water_2569-12.xlsx (month, พ.ศ.) or env-water_FY2570.xlsx. */
export function envExcelFileName(view: EnvWaterView): string {
  const p = view.period;
  if (p.month === null) return `env-water_FY${p.fiscalYear}.xlsx`;
  return `env-water_${Number(p.month.slice(0, 4)) + 543}-${p.month.slice(5, 7)}.xlsx`;
}
