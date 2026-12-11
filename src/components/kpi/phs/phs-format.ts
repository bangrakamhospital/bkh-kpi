/**
 * Display helpers of the PHS-KPI page. Pure, client and server safe.
 */
import { rateUnit } from "@/lib/kpi/phs/rate";
import type {
  PhsComparability,
  PhsFormula,
  PhsPopulation,
  PhsStatus,
  PhsStatusSource,
} from "@/lib/kpi/phs/types";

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
  none: "",
};

export const COMPARABILITY_CHIP: Record<PhsComparability, string> = {
  direct: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  part: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  differs: "bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200",
  none: "",
};

export const POPULATION_LABELS: Record<PhsPopulation, string> = {
  hospital: "รพ.",
  catchment: "เขต",
};

export const POPULATION_TITLES: Record<PhsPopulation, string> = {
  hospital: "ผู้รับบริการของโรงพยาบาล (อำเภอมีโรงพยาบาลเดียว)",
  catchment: "ประชากรเขตรับผิดชอบ รพ. (ต.บางระกำ) ไม่ใช่ทั้งอำเภอ",
};

export const GROUP_LABELS = {
  A: "A คำนวณจาก HOSxP ได้",
  B: "B ได้บางส่วน/ต้องอนุมาน",
  C: "C ไม่ใช่ข้อมูล HIS",
} as const;
