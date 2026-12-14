/**
 * Display helpers of the PHS-KPI page. Pure, client and server safe.
 */
import { rateUnit, STATUS_LABELS } from "@/lib/kpi/phs/rate";
import type {
  PhsComparability,
  PhsFormula,
  PhsGroup,
  PhsPopulation,
  PhsStatus,
  PhsStatusSource,
  PhsView,
} from "@/lib/kpi/phs/types";
import type { ExcelCell } from "../overview/ExcelDownloadButton";
import type { PhsExtraRow } from "./screening-links";

const rateFormat = new Intl.NumberFormat("th-TH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const countFormat = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });

export function formatRate(rate: number | null, formula: PhsFormula): string {
  if (rate === null) return "-";
  const unit = rateUnit(formula);
  return unit === "%" || unit === "" ? rateFormat.format(rate) : `${rateFormat.format(rate)} ${unit}`;
}

export function formatCount(n: number | null | undefined): string {
  return n === null || n === undefined ? "-" : countFormat.format(n);
}

const dateTimeFmt = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDateTime(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "-" : `${dateTimeFmt.format(d)} น.`;
}

export const STATUS_CHIP: Record<PhsStatus, string> = {
  pass: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  fail: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  pending: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300",
};

export const STATUS_SOURCE_LABELS: Record<PhsStatusSource, string> = {
  hospital: "ตามผล รพ.",
  province: "ตามผลจังหวัด",
  none: "ยังไม่มีผล",
};

export const COMPARABILITY_LABELS: Record<PhsComparability, string> = {
  direct: "เทียบได้ตรง",
  part: "ส่วนของอำเภอ",
  differs: "นิยามต่าง",
  close: "นิยามใกล้เคียง",
  none: "",
};

/** Shown instead of "A / B" of a small-cell result (/district, not logged in). */
export const SUPPRESSED_COUNTS = "A / B ปกปิด (จำนวนน้อย)";

export const COMPARABILITY_CHIP: Record<PhsComparability, string> = {
  direct: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  part: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  close: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300",
  differs: "bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200",
  none: "",
};

export const POPULATION_LABELS: Record<PhsPopulation, string> = {
  hospital: "รพ.",
  catchment: "เขต",
  district: "อำเภอ",
};

export const POPULATION_TITLES: Record<PhsPopulation, string> = {
  hospital: "ผู้รับบริการของโรงพยาบาล (อำเภอมีโรงพยาบาลเดียว)",
  catchment: "ประชากรเขตรับผิดชอบ รพ. (ต.บางระกำ) ไม่ใช่ทั้งอำเภอ",
  district: "ประชากรทั้งอำเภอบางระกำ (11 ตำบล) จาก HDC ทุกหน่วยบริการในอำเภอ",
};

export const GROUP_LABELS = {
  A: "A คำนวณจาก HOSxP ได้",
  B: "B ได้บางส่วน/ต้องอนุมาน",
  C: "C ไม่ใช่ข้อมูล HIS",
} as const;

/**
 * Wording of one PHS-KPI page (PhsView). "own" = the result the page
 * computes itself: ผล รพ. (HOSxP) on /hospital, ผล HDC on /district.
 * The hospital preset must keep the /hospital texts unchanged.
 */
export interface PhsViewText {
  /** Own result, e.g. "ผล รพ." (also used as "ตาม{own}"). */
  own: string;
  /** Short tag of the own result in status / monthly rows ("รพ."). */
  ownTag: string;
  /** Sub line of the first summary card. */
  ownCount: (n: number) => string;
  /** Table column of the own result. */
  ownColumn: string;
  /** Popup heading of the own result. */
  ownDetail: (dataAsOf: string) => string;
  /** Popup text when there is no own result. */
  ownMissing: string;
  /** Status sub line when the province has not reported. */
  pendingByOwn: string;
  /** Source filter option "has an own result". */
  ownFilter: string;
  /** Popup heading of the definition. */
  definitionTitle: string;
  groupLabels: Record<PhsGroup, string>;
  /** Monthly table: what the own row holds. */
  monthlyOwnNote: (showB: boolean) => string;
  provinceColumn: string;
  provinceDetail: string;
  /** Excel header prefix of the provincial figures. */
  provinceExcel: string;
  excelFile: string;
  excelTitle: (fiscalYear: number) => string;
  /** Excel header of the population column. */
  populationExcel: string;
  excelNotes: readonly string[];
  /** Extra (non PHS-KPI) table and its Excel rows. */
  extraTitle: string;
  extraNote: string;
  extraIdPrefix: string;
  extraExcelName: string;
  extraPopulation: string;
  extraActionHeader: string;
}

export const PHS_VIEW_TEXT: Record<PhsView, PhsViewText> = {
  hospital: {
    own: "ผล รพ.",
    ownTag: "รพ.",
    ownCount: (n) => `มีผล รพ. จาก HOSxP ${n} ตัว`,
    ownColumn: "ผล รพ. (เรียลไทม์)",
    ownDetail: (d) => `ผล รพ. (HOSxP, ข้อมูล ณ ${d})`,
    ownMissing: "ยังไม่มีผล รพ. ในระยะนี้",
    pendingByOwn: "ตามผล รพ. (จังหวัดยังไม่รายงาน)",
    ownFilter: "มีผล รพ. (HOSxP)",
    definitionTitle: "นิยามผล รพ.",
    groupLabels: GROUP_LABELS,
    monthlyOwnNote: (showB) =>
      `รพ. = จำนวน A ตามเดือนที่เกิดเหตุการณ์ (ไม่สะสม)${showB ? " และ B ตามเดือน" : ""}`,
    provinceColumn: "ผลอำเภอ (จังหวัด, อ้างอิง)",
    provinceDetail: "ผลอำเภอบางระกำ (จังหวัดรายงาน, อ้างอิง)",
    provinceExcel: "ผลอำเภอ (จังหวัด)",
    excelFile: "ตัวชี้วัดจังหวัด-PHS-KPI",
    excelTitle: (fy) => `ตัวชี้วัดจังหวัดพิษณุโลก (PHS-KPI) ปีงบประมาณ ${fy} — โรงพยาบาลบางระกำ`,
    populationExcel: "ประชากร รพ.",
    excelNotes: [
      "ผล รพ. คำนวณจาก HOSxP ของโรงพยาบาล (สะสมตั้งแต่ 1 ต.ค. ถึงวันที่ข้อมูล) ผลอำเภอเป็นค่าที่จังหวัดรายงาน (อ้างอิง)",
      "เขต = ประชากรเขตรับผิดชอบ รพ. (ต.บางระกำ) ไม่ใช่ทั้งอำเภอ",
      "ค่าสรุปเท่านั้น ไม่มีข้อมูลรายบุคคล",
    ],
    extraTitle: "ตัวชี้วัดเพิ่มเติมของโรงพยาบาล (ไม่อยู่ใน PHS-KPI)",
    extraNote:
      "ผลคัดกรองจาก HOSxP แบบเรียลไทม์ ประชากรเขตรับผิดชอบ รพ. ไม่นับรวมในการ์ดสรุปและ Excellence ของ PHS-KPI ด้านบน · ปุ่มแว่นขยายเปิดข้อมูลรายหมู่บ้าน",
    extraIdPrefix: "รพ.",
    extraExcelName: "ตัวชี้วัดเพิ่มเติมของ รพ. ไม่อยู่ใน PHS-KPI",
    extraPopulation: "เขตรับผิดชอบ รพ.",
    extraActionHeader: "รายหมู่บ้าน",
  },
  district: {
    own: "ผล HDC",
    ownTag: "HDC",
    ownCount: (n) => `มีผลทั้งอำเภอจาก HDC ${n} ตัว`,
    ownColumn: "ผล HDC ทั้งอำเภอ (ผลหลัก)",
    ownDetail: (d) => `ผล HDC ทั้งอำเภอ (ผลหลัก, ตัดข้อมูล ณ ${d})`,
    ownMissing: "ต้องเข้าสู่ระบบเพื่อดูผล HDC ของตัวชี้วัดนี้ (จำนวนน้อย)",
    pendingByOwn: "",
    ownFilter: "มีผล HDC",
    definitionTitle: "นิยามผล HDC",
    groupLabels: {
      A: "คำนวณจาก HDC 43 แฟ้มของอำเภอ",
      B: "ไม่แสดงในหน้านี้",
      C: "ไม่แสดงในหน้านี้",
    },
    monthlyOwnNote: () => "HDC = ยอดสะสมทั้งปีงบ ไม่มีรายเดือน (แสดง B, รวม A และอัตรา)",
    provinceColumn: "ผลจังหวัด (อ้างอิง)",
    provinceDetail: "ผลอำเภอบางระกำที่จังหวัดรายงาน (อ้างอิง)",
    provinceExcel: "ผลจังหวัด",
    excelFile: "ตัวชี้วัดอำเภอ-PHS-KPI",
    excelTitle: (fy) => `ตัวชี้วัดจังหวัดพิษณุโลก (PHS-KPI) ปีงบประมาณ ${fy} — อำเภอบางระกำ`,
    populationExcel: "ประชากร",
    excelNotes: [
      "ผล HDC (ผลหลัก ใช้กำหนดสถานะ) คำนวณจากฐาน HDC (43 แฟ้ม) ของอำเภอ ทุกหน่วยบริการ 11 ตำบล (ข้อมูลล่าช้าตามการส่งของแต่ละหน่วย และไม่มีบริการที่ได้รับนอกอำเภอ) ผลจังหวัดเป็นค่าที่อำเภอรายงานในระบบของจังหวัด (อ้างอิงเท่านั้น)",
      "แสดงเฉพาะตัวชี้วัดที่คำนวณจาก 43 แฟ้มได้ หน้านี้ไม่ใช้ข้อมูล HOSxP ตัวเลขจึงอาจต่างจากแท็บตัวชี้วัดในโรงพยาบาล",
      "ตัวที่มีจำนวนน้อย (1–4) ไม่แสดง A / B เมื่อไม่ได้เข้าสู่ระบบ",
      "ค่าสรุปเท่านั้น ไม่มีข้อมูลรายบุคคล",
    ],
    extraTitle: "ตัวชี้วัดเพิ่มเติมของอำเภอ (ไม่อยู่ใน PHS-KPI)",
    extraNote:
      "ผลจาก HDC ทั้งอำเภอ ไม่นับรวมในการ์ดสรุปและ Excellence ของ PHS-KPI ด้านบน · ปุ่มรายละเอียดเปิดข้อมูลรายตำบล / รายหมู่",
    extraIdPrefix: "อ.",
    extraExcelName: "ตัวชี้วัดเพิ่มเติมของอำเภอ ไม่อยู่ใน PHS-KPI",
    extraPopulation: "ทั้งอำเภอ (HDC)",
    extraActionHeader: "รายละเอียด",
  },
};

/** Excel rows of the extra (non PHS-KPI) table, same columns as the PHS table export. */
export function extraRowsExcel(rows: readonly PhsExtraRow[], view: PhsView): ExcelCell[][] {
  const t = PHS_VIEW_TEXT[view];
  return rows.map((r) => [
    `${t.extraIdPrefix}${r.no}`,
    `${r.title} (${r.subtitle}) — ${t.extraExcelName}`,
    "",
    "",
    r.criteria,
    r.error ? null : r.a,
    r.error ? null : r.b,
    r.rate,
    t.extraPopulation,
    "",
    null,
    null,
    null,
    `${STATUS_LABELS[r.status]} (${t.own})`,
    "",
    STATUS_LABELS[r.status],
  ]);
}
