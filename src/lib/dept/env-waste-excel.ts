import "server-only";

import ExcelJS from "exceljs";

import { periodLabel } from "@/components/dept/period";
import { formatThaiDate, formatThaiMonthShort } from "@/components/kpi/format";
import type { EnvRecord, EnvRecordWithNames } from "./env-types";
import {
  SITE_TYPE_LABELS,
  SPLIT_PARTS,
  WASTE_UNIT_LABELS,
  type SplitPart,
  type WasteDisposal,
  type WasteDisposalPublic,
  type WasteFormData,
  type WasteItem,
} from "./env-waste-types";
import { bucketGap, generalKg, infectiousKg, pcuKg, type EnvWasteView } from "./env-waste-view";

/**
 * Excel of the waste section of /dept/env for one period, server-side
 * only, from the same records / view as the page. Anonymous files hold
 * values and aggregates only (external sites as one total per day, no
 * slip numbers / contractor / baht / names). With an approved login:
 * + staff names, slip numbers, contractor, baht, cost per kg and kg per
 * external site and the notes. Every value is a plain cell (never a formula).
 */

type Cell = string | number | null;
type AnyRecord = EnvRecord | EnvRecordWithNames;

export interface EnvWasteExcelInput {
  view: EnvWasteView;
  items: WasteItem[];
  records: AnyRecord[];
  /** Full rows (login) or day + kg only (anonymous). */
  disposals: (WasteDisposal | WasteDisposalPublic)[];
  withNames: boolean;
  generatedAt: Date;
}

const HEADER_FILL = "FF115E59";
const GREY = "FF666666";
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
  ws.addRow([`สิ่งแวดล้อม (ขยะ) — ${title}`]).font = { bold: true, size: 14 };
  ws.addRow([`ช่วงเวลา: ${period} · ออกรายงานเมื่อ ${stampFmt.format(generatedAt)}`]).font = { italic: true, color: { argb: GREY } };
  ws.addRow([note]).font = { color: { argb: GREY } };
  ws.addRow([]);
  return ws;
}

function table(ws: ExcelJS.Worksheet, headers: string[], rows: Cell[][]) {
  const h = ws.addRow(headers);
  h.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  for (const values of rows) {
    const row = ws.addRow(values);
    headers.forEach((_, c) => {
      row.getCell(c + 1).border = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
    });
  }
  headers.forEach((text, i) => {
    const longest = Math.max(text.length, ...rows.map((r) => String(r[i] ?? "").length));
    ws.getColumn(i + 1).width = Math.min(Math.max(longest + 2, 8), 50);
  });
}

const v = (n: number | null | undefined): Cell => (n === null || n === undefined ? null : n);
const STAFF_HEADERS = ["ผู้บันทึก", "ผู้แก้ไขล่าสุด", "ผู้ควบคุม (ยืนยัน)"];
function staff(r: AnyRecord, withNames: boolean): Cell[] {
  if (!withNames) return [];
  const n = r as EnvRecordWithNames;
  return [n.createdByName ?? null, n.enteredByName ?? null, n.verifiedByName ?? null];
}
function forms<F extends keyof WasteFormData>(records: AnyRecord[], form: F) {
  return records
    .filter((r) => r.form === form)
    .map((r) => ({ rec: r, day: r.day, data: r.data as unknown as WasteFormData[F] }))
    .sort((a, b) => a.day.localeCompare(b.day));
}
const isFull = (d: WasteDisposal | WasteDisposalPublic): d is WasteDisposal => "docNo" in d;
const gapCell = (g: { gapKg: number | null; gapPct: number | null }) =>
  g.gapKg === null ? null : `${g.gapKg > 0 ? "+" : ""}${g.gapKg} กก.${g.gapPct !== null ? ` (${g.gapPct}%)` : ""}`;

export async function buildEnvWasteWorkbook(input: EnvWasteExcelInput): Promise<Buffer> {
  const { view, items, records, disposals, withNames, generatedAt } = input;
  const wb = new ExcelJS.Workbook();
  wb.creator = "bkh-kpi";
  wb.created = generatedAt;
  const label = periodLabel(view.period);
  const namesNote = withNames ? "" : " · ชื่อเจ้าหน้าที่ หมายเหตุ เลขที่ใบส่งของ ผู้รับกำจัด ค่ากำจัด และรายชื่อหน่วยบริการ เฉพาะผู้เข้าสู่ระบบ";

  // 1. summary
  const s = sheet(wb, "สรุป", "สรุปขยะมูลฝอย", label, generatedAt, `ข้อมูลกรอกโดยเจ้าหน้าที่รักษาความสะอาด · ช่องว่าง = ไม่นับ${namesNote}`);
  table(s, ["รายการ", "ค่า", "หน่วย"], [
    ["ขยะทั่วไป รวม", view.general.kg, "กก."],
    ["ขยะทั่วไป รอบเช้า / รอบบ่าย", `${view.general.morning} / ${view.general.afternoon}`, "กก."],
    ["ขยะทั่วไป วันที่ชั่ง", view.general.days, "วัน"],
    ["ขยะติดเชื้อในโรงพยาบาล", view.infectious.hospitalKg, "กก."],
    ...SPLIT_PARTS.map((p): Cell[] => [`  ชั่งแยก: ${p.label}`, view.infectious.parts[p.key], "กก."]),
    ["ขยะติดเชื้อจาก รพ.สต./คลินิก", view.infectious.externalKg, "กก."],
    ...view.infectious.siteTypes.map((t): Cell[] => [`  ${SITE_TYPE_LABELS[t.type]}`, t.kg, "กก."]),
    ["รวมขยะติดเชื้อที่ชั่ง", view.infectious.weighedKg, "กก."],
    ["ส่งกำจัด", view.disposal.kg, "กก."],
    ["จำนวนครั้งที่ส่งกำจัด", view.disposal.count, "ครั้ง"],
    ["ส่วนต่าง (ส่งกำจัด − ชั่ง)", gapCell(view.disposal), ""],
    ["ขยะอันตราย (เฉพาะรายการที่ชั่งเป็น กก.)", view.hazard.kgTotal, "กก."],
    ["วันอังคารที่บันทึกเก็บขยะ รพ.สต./คลินิก", `${view.collectionDaysRecorded} / ${view.collectionDays}`, "วัน"],
  ]);
  s.addRow([]);
  table(
    s,
    [view.granularity === "day" ? "วัน" : "เดือน", "ทั่วไป เช้า (กก.)", "ทั่วไป บ่าย (กก.)", "ติดเชื้อ ในโรงพยาบาล (กก.)", "ติดเชื้อ รพ.สต./คลินิก (กก.)", "ส่งกำจัด (กก.)", "ส่วนต่าง", "อันตราย (กก.)"],
    view.buckets.map((b) => [
      b.key.length === 10 ? formatThaiDate(b.key) : formatThaiMonthShort(b.key),
      b.generalMorning,
      b.generalAfternoon,
      b.infectiousHospital,
      b.infectiousExternal,
      b.disposed,
      view.granularity === "month" ? gapCell(bucketGap(b)) : null,
      b.hazardKg,
    ]),
  );

  // 2. general
  const g = sheet(wb, "ขยะทั่วไป", "มูลฝอยทั่วไปรายวัน", label, generatedAt, `กก.${namesNote}`);
  table(
    g,
    ["วันที่", "รอบเช้า (กก.)", "รอบบ่าย (กก.)", "รวม (กก.)", ...(withNames ? ["หมายเหตุ", ...STAFF_HEADERS] : [])],
    forms(records, "general").map(({ rec, day, data }) => [
      formatThaiDate(day),
      v(data.morning),
      v(data.afternoon),
      generalKg(data),
      ...(withNames ? [data.note || null, ...staff(rec, true)] : []),
    ]),
  );

  // 3. infectious per unit
  const usedUnits = new Set(forms(records, "infectious").flatMap(({ data }) => Object.keys(data.units)));
  const units = items.filter((i) => i.kind === "unit" && (i.active || usedUnits.has(i.code)));
  type UnitCol = { u: WasteItem; part: SplitPart | "total"; header: string };
  const unitCols = units.flatMap((u): UnitCol[] =>
    u.split ? SPLIT_PARTS.map((p) => ({ u, part: p.key, header: `${u.label} ${p.label}` })) : [{ u, part: "total" as const, header: u.label }],
  );
  const inf = sheet(wb, "ขยะติดเชื้อ", "ขยะติดเชื้อรายวันแยกหน่วยงาน (กก.)", label, generatedAt, `กก.${namesNote}`);
  table(
    inf,
    ["วันที่", ...unitCols.map((c) => c.header), "รวม (กก.)", ...(withNames ? ["หมายเหตุ", ...STAFF_HEADERS] : [])],
    forms(records, "infectious").map(({ rec, day, data }) => [
      formatThaiDate(day),
      ...unitCols.map((c) => v(data.units[c.u.code]?.[c.part])),
      infectiousKg(data),
      ...(withNames ? [data.note || null, ...staff(rec, true)] : []),
    ]),
  );
  inf.addRow([]);
  table(
    inf,
    ["หน่วยงาน", "รวม (กก.)", "วันที่บันทึก"],
    view.infectious.units.map((u) => [u.item.label, u.kg, u.days]),
  );

  // 4. disposal register
  const d = sheet(
    wb,
    "ส่งกำจัด",
    "ทะเบียนส่งขยะติดเชื้อไปกำจัด",
    label,
    generatedAt,
    `ส่วนต่างเทียบน้ำหนักที่ชั่ง: ${gapCell(view.disposal) ?? "-"}${namesNote}`,
  );
  const sortedD = [...disposals].sort((a, b) => a.day.localeCompare(b.day));
  if (withNames) {
    table(
      d,
      ["วันที่", "เล่มที่", "เลขที่ใบส่งของ", "ผู้รับกำจัด", "น้ำหนัก (กก.)", "จำนวนเงิน (บาท)", "บาท/กก.", "หมายเหตุ", "ผู้ส่ง (ผู้บันทึก)", "ผู้แก้ไขล่าสุด", "ผู้ควบคุม (ยืนยัน)"],
      sortedD.filter(isFull).map((x) => [
        formatThaiDate(x.day),
        x.bookNo || null,
        x.docNo,
        x.contractor || null,
        x.weightKg,
        v(x.amount),
        x.amount === null ? null : Math.round((x.amount / x.weightKg) * 100) / 100,
        x.note || null,
        x.createdByName,
        x.enteredByName,
        x.verifiedByName,
      ]),
    );
  } else {
    table(d, ["วันที่", "น้ำหนัก (กก.)"], sortedD.map((x) => [formatThaiDate(x.day), x.weightKg]));
  }

  // 5. hazard
  const usedHazard = new Set(forms(records, "hazard").flatMap(({ data }) => Object.keys(data.items)));
  const hazards = items.filter((i) => i.kind === "hazard" && (i.active || usedHazard.has(i.code)));
  const hz = sheet(wb, "ขยะอันตราย", "ขยะอันตรายรายวัน", label, generatedAt, `หน่วยตามหัวคอลัมน์${namesNote}`);
  table(
    hz,
    [
      "วันที่",
      ...hazards.map((h) => `${h.label} (${WASTE_UNIT_LABELS[h.unit]})`),
      "รายการเพิ่มเติม 1",
      "รายการเพิ่มเติม 2",
      ...(withNames ? ["หมายเหตุ", ...STAFF_HEADERS] : []),
    ],
    forms(records, "hazard").map(({ rec, day, data }) => [
      formatThaiDate(day),
      ...hazards.map((h) => v(data.items[h.code])),
      ...[0, 1].map((i) => {
        const x = data.extra[i];
        return x ? `${x.label}${x.amount !== null ? ` ${x.amount}` : ""}${x.unit ? ` ${x.unit}` : ""}` : null;
      }),
      ...(withNames ? [data.note || null, ...staff(rec, true)] : []),
    ]),
  );

  // 6. external sites (Tuesday round)
  const p = sheet(wb, "รพ.สต.", "ขยะติดเชื้อที่เก็บจาก รพ.สต./คลินิก (วันอังคาร)", label, generatedAt, `กก.${namesNote}`);
  const pcu = forms(records, "pcu");
  if (withNames) {
    const used = new Set(pcu.flatMap(({ data }) => Object.keys(data.sites)));
    const sites = items.filter((i) => i.kind === "site" && (i.active || used.has(i.code)));
    table(
      p,
      ["วันที่", ...sites.map((x) => `${x.label} (${x.siteType ? SITE_TYPE_LABELS[x.siteType] : "-"})`), "รวม (กก.)", "หมายเหตุ", ...STAFF_HEADERS],
      pcu.map(({ rec, day, data }) => [formatThaiDate(day), ...sites.map((x) => v(data.sites[x.code])), pcuKg(data), data.note || null, ...staff(rec, true)]),
    );
  } else {
    table(p, ["วันที่", "รวม (กก.)"], pcu.map(({ day, data }) => [formatThaiDate(day), pcuKg(data)]));
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** ASCII file name: env-waste_2569-12.xlsx (month, พ.ศ.) or env-waste_FY2570.xlsx. */
export function envWasteExcelFileName(view: EnvWasteView): string {
  const pd = view.period;
  if (pd.month === null) return `env-waste_FY${pd.fiscalYear}.xlsx`;
  return `env-waste_${Number(pd.month.slice(0, 4)) + 543}-${pd.month.slice(5, 7)}.xlsx`;
}

