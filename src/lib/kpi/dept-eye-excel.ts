import "server-only";

import ExcelJS from "exceljs";

import { bucketTitle } from "@/components/dept/eye/buckets";
import { SUPPRESSED, SUPPRESSION_NOTE } from "@/components/dept/format";
import {
  entryPeriodLabel,
  fiscalYearToDateLabel,
  periodLabel,
} from "@/components/dept/period";
import { formatThaiMonthShort } from "@/components/kpi/format";
import type { DeptExpenseRow } from "@/lib/dept/expense-types";
import {
  EYE_WARD_TYPES,
  type EyeFinanceView,
  sumMonthRows,
  sumWardTypes,
  WARD_LABELS,
} from "@/lib/kpi/dept-eye-finance-view";
import type { EyeCounts, EyeDailyOps, EyePeriod, EyeWardMoney } from "@/lib/kpi/dept-eye-types";

/**
 * Excel of /dept/eye for one period (server-side only), built from the
 * SAME models the page renders:
 *  - `counts`: getEyeCounts (already small-cell suppressed; null = hidden,
 *    written as "ปกปิด", the raw value never reaches this module)
 *  - `dailyOps`: getEyeDailyOps, exact operations per day of the month
 *    (only when the caller saw an approved session AND a month is
 *    selected; else null and no per-day operation is written anywhere)
 *  - `finance`: buildEyeFinanceView (only when the caller saw an approved
 *    session; else null and no finance sheet is written)
 *  - `expenseLines`: per-person expense lines (only when the caller has
 *    the department view right, see requireDeptView; else null)
 * Every sheet: title row, period + export time row, definition row.
 * Values are plain (never formulas): free text (item, person, note) is a
 * string cell, so it cannot become an Excel formula.
 * Definitions: docs/kpi/dept-eye.md.
 */

export interface EyeExcelInput {
  period: EyePeriod;
  counts: EyeCounts;
  /** Login only, month view only; null = no per-day operations in the file. */
  dailyOps: EyeDailyOps | null;
  finance: EyeFinanceView | null;
  /** Lines of the selected month (or the fiscal year); null = not allowed. */
  expenseLines: DeptExpenseRow[] | null;
  generatedAt: Date;
}

type Cell = string | number | null;
type Fmt = "int" | "baht" | "text";

interface Column {
  header: string;
  format?: Fmt;
}

interface Table {
  caption?: string;
  columns: Column[];
  rows: Cell[][];
  footer?: Cell[][];
  notes?: string[];
}

const XLSX_FMT: Record<Exclude<Fmt, "text">, string> = { int: "#,##0", baht: "#,##0.00" };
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

/** Suppressed count -> "ปกปิด" (exactly as on the page). */
const count = (n: number | null): Cell => (n === null ? SUPPRESSED : n);
/** Money not available (expense / net without ERP) -> "-" (as on the page). */
const money = (n: number | null): Cell => (n === null ? "-" : n);

/** Visible width of a string: Thai combining marks take no column. */
function displayWidth(text: string): number {
  return text.replace(/[ัิ-ฺ็-๎]/g, "").length;
}

function writeTable(ws: ExcelJS.Worksheet, t: Table): void {
  if (t.caption) ws.addRow([t.caption]).font = { bold: true };
  const header = ws.addRow(t.columns.map((c) => c.header));
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  const add = (values: Cell[], bold: boolean) => {
    const row = ws.addRow(values);
    t.columns.forEach((col, i) => {
      const cell = row.getCell(i + 1);
      const v = values[i];
      if (typeof v === "number" && col.format && col.format !== "text") cell.numFmt = XLSX_FMT[col.format];
      if (typeof v === "string" && col.format && col.format !== "text") cell.alignment = { horizontal: "right" };
      cell.border = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
      if (bold) cell.font = { bold: true };
    });
  };
  t.rows.forEach((r) => add(r, false));
  t.footer?.forEach((r) => add(r, true));
  t.notes?.forEach((n) => (ws.addRow([n]).font = { color: { argb: GREY } }));
}

function fitColumns(ws: ExcelJS.Worksheet, firstTableRow: number): void {
  const widths: number[] = [];
  ws.eachRow((row, rowNumber) => {
    if (rowNumber < firstTableRow) return;
    // single-cell rows (captions, notes) may overflow; they do not size columns
    if (row.actualCellCount <= 1) return;
    row.eachCell((cell, col) => {
      const v = cell.value;
      const text = v === null || v === undefined ? "" : typeof v === "number" ? v.toLocaleString("en-US") : String(v);
      widths[col] = Math.max(widths[col] ?? 0, displayWidth(text));
    });
  });
  widths.forEach((w, col) => {
    if (col > 0) ws.getColumn(col).width = Math.min(Math.max(w + 2, 8), 60);
  });
}

function addSheet(
  wb: ExcelJS.Workbook,
  name: string,
  head: { title: string; period: string; definition: string; generatedAt: Date },
  tables: Table[],
): void {
  const ws = wb.addWorksheet(name);
  ws.addRow([`คลินิกตา — ${head.title}`]).font = { bold: true, size: 14 };
  ws.addRow([`ช่วงเวลา: ${head.period} · ออกรายงานเมื่อ ${stampFmt.format(head.generatedAt)}`]).font = {
    italic: true,
    color: { argb: GREY },
  };
  ws.addRow([`นิยาม/หมายเหตุ: ${head.definition}`]).font = { color: { argb: GREY } };
  const firstTableRow = ws.rowCount + 2;
  tables.forEach((t) => {
    ws.addRow([]);
    writeTable(ws, t);
  });
  fitColumns(ws, firstTableRow);
}

const perCase = (w: EyeWardMoney): Cell => (w.admissions > 0 ? w.baht / w.admissions : "-");

/** Build the workbook (sheets depend on what the caller may see). */
export async function buildEyeWorkbook(input: EyeExcelInput): Promise<Buffer> {
  const { period, counts: c, dailyOps, finance: f, expenseLines, generatedAt } = input;
  const wb = new ExcelJS.Workbook();
  wb.creator = "bkh-kpi";
  wb.created = generatedAt;

  const label = periodLabel(period);
  const unit = c.granularity === "day" ? "วัน" : "เดือน";
  const per = c.granularity === "day" ? "รายวัน" : "รายเดือน";
  const head = (title: string, definition: string, p = label) => ({ title, period: p, definition, generatedAt });

  // 1. summary (cards)
  const summaryRows: Cell[][] = [
    ["ยอดตรวจ (visit)", label, count(c.visits), "ครั้ง", "visit ที่แผนกหลักเป็นคลินิกตา ตามวันที่มารับบริการ"],
    ["วันเปิดคลินิก", label, c.clinicDays, "วัน", "จำนวนวันที่มี visit อย่างน้อย 1"],
    ["ผู้ป่วย (คน ไม่ซ้ำ)", label, count(c.persons), "คน", "นับคนไม่ซ้ำในช่วงที่เลือก"],
    ["ผ่าตัดต้อเนื้อ", label, count(c.pterygium), "ครั้ง", "ICD-9-CM 11.3x ตามวันผ่าตัด"],
    ["ผ่าตัดต้อกระจก", label, count(c.cataract), "ครั้ง", "ICD-9-CM 13.1x–13.6x ตามวันผ่าตัด"],
  ];
  const summaryFinance: Cell[][] = [];
  if (f) {
    const t = f.totals;
    const expenseLabel = entryPeriodLabel(period.fiscalYear, period.month, f.lastMonth);
    const net = t.expenseBaht === null ? null : t.revenueBaht - t.expenseBaht;
    summaryFinance.push(
      ["รายได้ OPD คลินิกตา", label, t.opdBaht, "บาท", "ค่ารักษาของ visit คลินิกตา"],
      [
        "รายได้ผ่าตัดต้อกระจก",
        label,
        t.ward.CATARACT.baht,
        "บาท",
        `${t.ward.CATARACT.admissions} ราย`,
      ],
      [
        "รายได้ผ่าตัดต้อเนื้อ",
        label,
        t.ward.PTERYGIUM.baht,
        "บาท",
        `${t.ward.PTERYGIUM.admissions} ราย`,
      ],
      ["รายได้รวมคลินิก", label, t.revenueBaht, "บาท", "OPD + หอผู้ป่วยตาทั้งหมด (รวมอื่นๆ / ยังไม่ลงรหัส)"],
      [
        "รายจ่ายคลินิก",
        expenseLabel,
        money(t.expenseBaht),
        "บาท",
        t.expenseBaht === null ? "อ่านข้อมูลรายจ่ายไม่ได้" : "รายจ่ายเหมาทั้งเดือน เฉพาะรายการที่กรอก (ไม่รวมรายการเดือนล่วงหน้า)",
      ],
      [
        "สุทธิ (รายได้ − รายจ่าย)",
        label,
        money(net),
        "บาท",
        period.closed
          ? "รายได้ของช่วงนี้ − รายจ่ายของเดือนในช่วงนี้ (ประมาณการ)"
          : "รายได้ถึงวันที่มีข้อมูล − รายจ่ายเหมาทั้งเดือน (เดือนปัจจุบันยังไม่สิ้นสุด) ประมาณการ",
      ],
    );
  }
  const summaryColumns: Column[] = [
    { header: "หัวข้อ" },
    { header: "ช่วงเวลา" },
    { header: "ค่า", format: "int" },
    { header: "หน่วย" },
    { header: "หมายเหตุ" },
  ];
  addSheet(
    wb,
    "สรุป",
    head(
      "สรุป",
      f
        ? "จำนวน (สาธารณะ) ปกปิดจำนวนน้อย · การเงิน = ค่ารักษาที่เรียกเก็บ (ประมาณการ ไม่ใช่เงินที่ได้รับจริง) รายจ่าย = รายการที่กรอกเอง"
        : "จำนวน (สาธารณะ) ปกปิดจำนวนน้อย · ข้อมูลการเงินแสดงเฉพาะผู้ที่เข้าสู่ระบบ จึงไม่อยู่ในไฟล์นี้",
    ),
    [
      { caption: "จำนวน", columns: summaryColumns, rows: summaryRows, notes: [SUPPRESSION_NOTE] },
      ...(f
        ? [
            {
              caption: "การเงิน (บาท)",
              columns: summaryColumns.map((col) => (col.header === "ค่า" ? { ...col, format: "baht" as const } : col)),
              rows: summaryFinance,
            },
          ]
        : []),
    ],
  );

  // 2. visits / operations per bucket. Operations: per month (year view,
  // public, suppressed), per day only with `dailyOps` (login, exact),
  // otherwise no operation column at all.
  const dailyByKey = new Map(dailyOps?.buckets.map((b) => [b.key, b]));
  const opsCells: ((i: number) => Cell[]) | null = c.opsBuckets
    ? (i) => [count(c.opsBuckets![i].pterygium), count(c.opsBuckets![i].cataract)]
    : dailyOps
      ? (i) => {
          const d = dailyByKey.get(c.buckets[i].key);
          return [d?.pterygium ?? 0, d?.cataract ?? 0];
        }
      : null;
  const opsTotal: Cell[] = dailyOps ? [dailyOps.pterygium, dailyOps.cataract] : [count(c.pterygium), count(c.cataract)];
  const bucketNotes = ["จำนวนผู้ป่วย (คนไม่ซ้ำ) มีเฉพาะผลรวมของช่วง ดูแผ่นงาน “สรุป”"];
  if (dailyOps) {
    bucketNotes.push("ผ่าตัดรายวัน (รวมแถวรวม): ตัวเลขจริง ไม่ปกปิด เฉพาะผู้ที่เข้าสู่ระบบ ห้ามเผยแพร่ ยอดตรวจยังปกปิดตามกติกาสาธารณะ");
  } else if (!opsCells) {
    bucketNotes.push("จำนวนผ่าตัดรายวันแสดงเฉพาะผู้ที่เข้าสู่ระบบ ยอดรวมของเดือนดูแผ่นงาน “สรุป”");
  }
  bucketNotes.push(SUPPRESSION_NOTE);
  addSheet(
    wb,
    `ยอดตรวจ${per}`,
    head(
      opsCells ? `ยอดตรวจและจำนวนผ่าตัด${per}` : `ยอดตรวจ${per}`,
      opsCells
        ? "visit ที่แผนกหลัก (main_dep) เป็นคลินิกตา ตามวันที่มารับบริการ · ผ่าตัด = admission ที่มีรหัสหัตถการ (iptoprt) ต้อเนื้อ 11.3x / ต้อกระจก 13.1x–13.6x ตามวันผ่าตัด"
        : "visit ที่แผนกหลัก (main_dep) เป็นคลินิกตา ตามวันที่มารับบริการ",
    ),
    [
      {
        columns: [
          { header: unit },
          { header: "visit", format: "int" },
          ...(opsCells
            ? [
                { header: "ผ่าตัดต้อเนื้อ", format: "int" as const },
                { header: "ผ่าตัดต้อกระจก", format: "int" as const },
              ]
            : []),
        ],
        rows: c.buckets.map((b, i) => [bucketTitle(b.key), count(b.visits), ...(opsCells ? opsCells(i) : [])]),
        footer: [["รวม", count(c.visits), ...(opsCells ? opsTotal : [])]],
        notes: bucketNotes,
      },
    ],
  );

  // 3. top diagnoses
  addSheet(
    wb,
    "วินิจฉัย",
    head(
      `การวินิจฉัยที่พบบ่อย (${c.dx.length} อันดับ)`,
      "รหัส ICD-10 ใน ovstdiag ของ visit คลินิกตา ทั้งวินิจฉัยหลักและรอง (ไม่รวมรหัสหัตถการ ICD-9-CM) นับ visit ที่มีรหัสนั้น เรียงตามจำนวน แถวที่ปกปิดอยู่ท้ายตารางเรียงตามรหัส",
    ),
    [
      {
        columns: [
          { header: "ลำดับ", format: "int" },
          { header: "ICD-10" },
          { header: "ชื่อโรค (ไทย)" },
          { header: "ชื่อโรค (อังกฤษ)" },
          { header: "visit (ทุกตำแหน่ง)", format: "int" },
        ],
        rows: c.dx.map((r, i) => [i + 1, r.code, r.nameTh, r.nameEn, count(r.visits)]),
        notes: c.dx.length === 0 ? ["ไม่มีข้อมูลในช่วงที่เลือก"] : [SUPPRESSION_NOTE],
      },
    ],
  );

  // 4. diagnosis trend (same rows as the page: buckets with any visit)
  const trend = c.dxTrend;
  const trendRows = trend.rows.filter((r) => r.values.some((v) => v !== 0));
  addSheet(
    wb,
    "แนวโน้มวินิจฉัย",
    head(
      `แนวโน้มการวินิจฉัย ${trend.codes.length} อันดับแรก (${per})`,
      `จำนวน visit ที่มีรหัสนั้น (ทุกตำแหน่ง เหมือนแผ่นงาน “วินิจฉัย”) แสดงเฉพาะ${unit}ที่มี visit`,
    ),
    [
      {
        columns: [
          { header: unit },
          ...trend.codes.map((x) => ({ header: x.name ? `${x.code} ${x.name}` : x.code, format: "int" as const })),
        ],
        rows: trendRows.map((r) => [bucketTitle(r.key), ...r.values.map(count)]),
        notes: trend.codes.length === 0 || trendRows.length === 0 ? ["ไม่มีข้อมูลในช่วงที่เลือก"] : [SUPPRESSION_NOTE],
      },
    ],
  );

  if (!f) return Buffer.from(await wb.xlsx.writeBuffer());

  // 5. revenue (login only)
  const t = f.totals;
  const wardSum = sumWardTypes(t.ward);
  const fper = f.granularity === "day" ? "รายวัน" : "รายเดือน";
  addSheet(
    wb,
    "รายได้",
    head(
      "รายได้ของคลินิก",
      "รายได้ = ค่ารักษาที่เรียกเก็บ (ประมาณการ ไม่ใช่เงินที่ได้รับจริง) รายได้รวมคลินิก = OPD คลินิกตา + ผู้ป่วยหอผู้ป่วยตาทั้งหมด (ผ่าตัดต้อกระจก + ต้อเนื้อ + อื่นๆ) ไม่นับซ้ำ",
    ),
    [
      {
        caption: "รายได้ตามประเภท (บาท)",
        columns: [
          { header: "ประเภท" },
          { header: "ราย", format: "int" },
          { header: "รายได้ (บาท)", format: "baht" },
          { header: "เฉลี่ย/ราย (บาท)", format: "baht" },
        ],
        rows: [
          ["OPD คลินิกตา", "-", t.opdBaht, "-"],
          ...EYE_WARD_TYPES.map((k): Cell[] => [WARD_LABELS[k], t.ward[k].admissions, t.ward[k].baht, perCase(t.ward[k])]),
        ],
        footer: [["รายได้รวมคลินิก", "-", t.revenueBaht, "-"]],
        notes: [
          f.coding.admissions === 0
            ? "หอผู้ป่วยตา: ไม่มีผู้ป่วยรับไว้ในช่วงนี้"
            : `หอผู้ป่วยตา: รับไว้ในช่วงนี้ ${f.coding.admissions} ราย ในจำนวนนี้ยังไม่มีรหัสผ่าตัดต้อเนื้อ/ต้อกระจก ${f.coding.withoutCode} ราย (ตัวเลขผ่าตัดช่วงล่าสุดอาจเพิ่มขึ้นหลังลงรหัส)`,
        ],
      },
      {
        caption: "รายได้จากผ่าตัด แยกหมวดค่ารักษา (บาท)",
        columns: [
          { header: "ประเภท" },
          { header: "ราย", format: "int" },
          { header: "หัตถการ/วิสัญญี", format: "baht" },
          { header: "อวัยวะเทียม/อุปกรณ์ (เลนส์)", format: "baht" },
          { header: "ยา", format: "baht" },
          { header: "ค่าห้อง", format: "baht" },
          { header: "อื่นๆ", format: "baht" },
          { header: "รวม", format: "baht" },
          { header: "เฉลี่ย/ราย", format: "baht" },
        ],
        rows: EYE_WARD_TYPES.map((k) => {
          const w = t.ward[k];
          return [WARD_LABELS[k], w.admissions, w.procedureBaht, w.deviceBaht, w.drugBaht, w.roomBaht, w.otherBaht, w.baht, perCase(w)];
        }),
        footer: [
          [
            "รวมหอผู้ป่วยตา",
            wardSum.admissions,
            wardSum.procedureBaht,
            wardSum.deviceBaht,
            wardSum.drugBaht,
            wardSum.roomBaht,
            wardSum.otherBaht,
            wardSum.baht,
            perCase(wardSum),
          ],
        ],
        notes: [
          "หมวดตาม an_stat: หัตถการ/วิสัญญี inc06, อวัยวะเทียม/อุปกรณ์ inc08, ยา inc12, ค่าห้อง inc16 · มีรหัสต้อกระจก = ต้อกระจก (แม้มีรหัสต้อเนื้อด้วย), มีเฉพาะต้อเนื้อ = ต้อเนื้อ, ไม่มีทั้งสอง = อื่นๆ / ยังไม่ลงรหัส",
        ],
      },
      {
        caption: `รายได้จากผ่าตัด${fper} (ตามวันจำหน่าย)`,
        columns: [
          { header: f.granularity === "day" ? "วันที่จำหน่าย" : "เดือน" },
          ...EYE_WARD_TYPES.flatMap((k): Column[] => [
            { header: `${WARD_LABELS[k]} (บาท)`, format: "baht" },
            { header: `${WARD_LABELS[k]} (ราย)`, format: "int" },
          ]),
        ],
        rows: f.surgeryBuckets.map((b) => [
          bucketTitle(b.key),
          ...EYE_WARD_TYPES.flatMap((k) => [b.ward[k].baht, b.ward[k].admissions]),
        ]),
        notes: ["ค่ารักษาทั้ง admission (an_stat) ของผู้ป่วยหอผู้ป่วยตา ตามวันจำหน่าย"],
      },
    ],
  );

  // 6. revenue vs expense per month (fiscal year to the period end)
  const total = sumMonthRows(f.monthRows);
  const netOf = (r: { revenueBaht: number; expenseBaht: number | null }) =>
    r.expenseBaht === null ? null : r.revenueBaht - r.expenseBaht;
  const monthTable: Table = {
    caption: "รายได้เทียบรายจ่ายรายเดือน (บาท)",
    columns: [
      { header: "เดือน" },
      { header: "OPD คลินิก", format: "baht" },
      { header: "ผ่าตัดต้อกระจก", format: "baht" },
      { header: "ผ่าตัดต้อเนื้อ", format: "baht" },
      { header: "หอตา อื่นๆ", format: "baht" },
      { header: "รายได้รวม", format: "baht" },
      { header: "รายจ่าย", format: "baht" },
      { header: "สุทธิ", format: "baht" },
    ],
    rows: f.monthRows.map((r) => [
      formatThaiMonthShort(r.month),
      r.opdBaht,
      r.cataractBaht,
      r.pterygiumBaht,
      r.otherWardBaht,
      r.revenueBaht,
      money(r.expenseBaht),
      money(netOf(r)),
    ]),
    footer: [
      [
        "รวม",
        total.opdBaht,
        total.cataractBaht,
        total.pterygiumBaht,
        total.otherWardBaht,
        total.revenueBaht,
        money(total.expenseBaht),
        money(netOf(total)),
      ],
    ],
    notes: t.expenseBaht === null ? ["อ่านข้อมูลรายจ่ายไม่ได้ จึงไม่แสดงรายจ่ายและสุทธิ (“-”)"] : [],
  };
  addSheet(
    wb,
    "รายได้-รายจ่ายรายเดือน",
    head(
      "รายได้เทียบรายจ่ายรายเดือน",
      "รายได้ = ค่ารักษาที่เรียกเก็บ: OPD ตามวันที่มารับบริการ, หอผู้ป่วยตาตามวันจำหน่าย ไม่นับซ้ำ · รายจ่าย = ผลรวมรายการที่กรอกในเดือนนั้น (ยอดรวมรายเดือน)",
      fiscalYearToDateLabel(period),
    ),
    [monthTable],
  );

  // 7. per-person expense lines (department view right only)
  if (expenseLines) {
    const isAdvance = (r: DeptExpenseRow) => r.month > f.lastMonth;
    const counted = expenseLines.reduce((s, r) => s + (isAdvance(r) ? 0 : r.amount), 0);
    addSheet(
      wb,
      "รายจ่ายรายบุคคล",
      head(
        "รายจ่ายที่กรอก (รายบุคคล)",
        "รายการที่หัวหน้าหน่วยงาน/การเงินกรอกเอง เช่น ค่าจ้างจักษุแพทย์แบบเหมารายเดือน · ข้อมูลรายบุคคล ใช้ภายในเท่านั้น ห้ามเผยแพร่",
        entryPeriodLabel(period.fiscalYear, period.month, f.lastMonth),
      ),
      [
        {
          columns: [
            { header: "เดือน" },
            { header: "รายการ" },
            { header: "ชื่อผู้รับเงิน" },
            { header: "จำนวนเงิน (บาท)", format: "baht" },
            { header: "หมายเหตุ" },
            { header: "ผู้บันทึกล่าสุด" },
            { header: "สถานะ" },
          ],
          rows: expenseLines.map((r) => [
            formatThaiMonthShort(r.month),
            r.item,
            r.personName || "-",
            r.amount,
            r.note || "-",
            r.enteredByName || "-",
            isAdvance(r) ? "ล่วงหน้า (ไม่รวมในยอด)" : "",
          ]),
          footer: [["รวม (ไม่รวมรายการล่วงหน้า)", "", "", counted, "", "", ""]],
          notes: expenseLines.length === 0 ? ["ยังไม่มีรายการในช่วงนี้"] : [],
        },
      ],
    );
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** ASCII file name: eye-clinic_2569-11.xlsx (month, พ.ศ.) or eye-clinic_FY2570.xlsx. */
export function eyeExcelFileName(period: EyePeriod): string {
  if (period.month === null) return `eye-clinic_FY${period.fiscalYear}.xlsx`;
  const year = Number(period.month.slice(0, 4)) + 543;
  return `eye-clinic_${year}-${period.month.slice(5, 7)}.xlsx`;
}
