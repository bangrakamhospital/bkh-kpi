import type { DistrictKpiCode, DistrictOnlyCode } from "@/lib/kpi/types";
import { DISTRICT_ONLY_CATEGORY } from "@/lib/kpi/categories";
import {
  CAVITY_FREE_INDICATOR,
  DISTRICT_ONLY_RATIO_INDICATORS,
  DSPM_INDICATOR,
} from "@/lib/kpi/screening-indicators";
import { INDICATOR_ROWS } from "./indicator-rows";
import type { AccentKey } from "./indicator-theme";

/** Accent colour of each district indicator (same as the hospital table). */
export const DISTRICT_ACCENT: Record<DistrictKpiCode, AccentKey> = {
  DM: "dm",
  HT: "ht",
  CX: "cervix",
  BR: "breast",
  DMC: "confirmDm",
  HTC: "confirmHt",
  RLU_HBA1C: "hba1c",
  RLU_LDL: "ldl",
  RLU_CR: "creatinine",
  CKD5: "ckd5",
  STEMI: "stemi",
  DSPM: "dspm",
  CAVITY_FREE: "cavityFree",
  RLU_HBA1C_REPEAT: "hba1c",
  RLU_LDL_REPEAT: "ldl",
  RLU_CHOL_REPEAT: "ht",
  RLU_TG_REPEAT: "confirmHt",
};

/** District-only indicators (HDC reports without a hospital-page row). */
const DISTRICT_ONLY_LABEL: Record<DistrictOnlyCode, string> = {
  DSPM: DSPM_INDICATOR.shortName,
  CAVITY_FREE: CAVITY_FREE_INDICATOR.shortName,
  RLU_HBA1C_REPEAT: DISTRICT_ONLY_RATIO_INDICATORS.RLU_HBA1C_REPEAT.shortName,
  RLU_LDL_REPEAT: DISTRICT_ONLY_RATIO_INDICATORS.RLU_LDL_REPEAT.shortName,
  RLU_CHOL_REPEAT: DISTRICT_ONLY_RATIO_INDICATORS.RLU_CHOL_REPEAT.shortName,
  RLU_TG_REPEAT: DISTRICT_ONLY_RATIO_INDICATORS.RLU_TG_REPEAT.shortName,
};

function isDistrictOnly(code: DistrictKpiCode): code is DistrictOnlyCode {
  return code in DISTRICT_ONLY_CATEGORY;
}

/**
 * Button label = hospital-page number + title (INDICATOR_ROWS), e.g.
 * "1. คัดกรองเบาหวาน", so both tabs use the same names / numbering.
 * District-only indicators have no number.
 */
export function districtLabel(code: DistrictKpiCode): string {
  if (isDistrictOnly(code)) return DISTRICT_ONLY_LABEL[code];
  const row = INDICATOR_ROWS.find((r) => r.code === code);
  return row ? `${row.no}. ${row.title}` : code;
}

/** RLU = lab test indicators (A = "ได้รับการตรวจ"). */
export function isLabIndicator(code: DistrictKpiCode): boolean {
  return code.startsWith("RLU_");
}

/** RLU repeat-within-90-days indicators (A = "ตรวจซ้ำ", lower is better). */
export function isRepeatLabIndicator(code: DistrictKpiCode): boolean {
  return isLabIndicator(code) && code.endsWith("_REPEAT");
}

/** Wording of A for ratio indicators. */
export function numeratorLabel(code: DistrictKpiCode): string {
  if (isRepeatLabIndicator(code)) return "จำนวนที่ได้รับการตรวจซ้ำภายใน 90 วัน";
  if (isLabIndicator(code)) return "จำนวนที่ได้รับการตรวจ";
  if (code === "DMC" || code === "HTC") return "จำนวนที่ได้รับการยืนยันวินิจฉัย";
  return "จำนวนที่ได้รับการคัดกรอง";
}
