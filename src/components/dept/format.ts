import { formatBaht, formatNumber } from "@/components/kpi/format";

/** Text of a small-cell suppressed count (null = hidden, see suppressSeries). */
export const SUPPRESSED = "ปกปิด";

export const countText = (n: number | null): string => (n === null ? SUPPRESSED : formatNumber(n));

export const bahtText = (n: number): string => formatBaht(n);

export const SUPPRESSION_NOTE =
  "จำนวน 1–4 แสดงเป็น “ปกปิด” เพื่อป้องกันการระบุตัวบุคคล (อาจปกปิดค่าเพิ่มอีก 1 ช่องเพื่อไม่ให้คำนวณย้อนกลับได้)";
