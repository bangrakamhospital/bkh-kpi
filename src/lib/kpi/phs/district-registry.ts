/**
 * PHS-KPI on /district: which provincial district-level KPIs the district
 * page computes itself from the district HDC database (never HOSxP), and
 * the HDC definition of each. Pure data, safe for server and client.
 *
 * A KPI is mapped only when the HDC indicator of the old district page
 * measures the same A / B as the provincial KPI (docs/kpi/phs-kpi-district.md).
 * Not mapped on purpose:
 *  - KPI11 (CKD5): the province / KPI Template count new stage 5 cases from
 *    eGFR (LABFU); the district HDC indicator counts the first N18.5
 *    diagnosis -> listed as an extra district indicator instead.
 *  - KPI26.1 / 26.2 / 26.6 / 26.7 (repeat test within 90 days): HDC 11.1 /
 *    11.2 / 11.6 / 11.7 of the district page count PERSONS; the province
 *    counts TESTS (its B is larger than the whole diabetes registry of the
 *    district, e.g. 14,179 vs 7,172 for FY2569) -> extra indicators.
 *  - DM / HT / CX / BR screening: not district-level PHS-KPIs -> extra.
 */
import type { DistrictKpiCode } from "@/lib/kpi/types";
import type { PhsFeasibility } from "./registry";

export interface PhsDistrictSource {
  /** District indicator (HDC) of the result and of the detail popup. */
  code: DistrictKpiCode;
  /**
   * Small numbers (deaths): no figure in the page; the popup loads it from
   * the login-only API (DistrictStemiPanel).
   */
  loginOnly?: boolean;
  feasibility: PhsFeasibility;
}

const HDC_SCOPE =
  "ประชากรทั้งอำเภอบางระกำ 11 ตำบล จากฐาน HDC (43 แฟ้ม) ของอำเภอ ข้อมูลล่าช้าตามการส่งของแต่ละหน่วยบริการ";

const mapped = (definition: string, comparability: PhsFeasibility["comparability"] = "direct"): PhsFeasibility => ({
  group: "A",
  comparability,
  population: "district",
  definition: `${HDC_SCOPE} | ${definition}`,
});

const RLU_DM =
  "ผู้ป่วยเบาหวาน (แฟ้ม CHRONIC E10–E14 ยังรักษาอยู่) ที่อาศัยในอำเภอ (ทะเบียน 1, 3)";

/** PHS-KPI id -> district HDC source (mapped KPIs only). */
export const PHS_DISTRICT_SOURCES: Readonly<Record<string, PhsDistrictSource>> = {
  KPI02: {
    code: "DSPM",
    feasibility: mapped(
      "B = เด็กไทยในอำเภออายุครบ 9, 18, 30, 42, 60 เดือนในปีงบ ที่ได้รับการคัดกรองพัฒนาการ (ภายใน 30 วันหลังอายุครบ) | A = ใน B ที่พัฒนาการสมวัยครั้งแรก + สงสัยล่าช้าแล้วติดตามกระตุ้นได้สมวัยภายใน 30 วัน | ตัวหารเป็นเด็กที่ได้รับการคัดกรองตามจังหวัด (ร้อยละสมวัยในตารางรายงาน HDC ด้านล่างหารด้วยเป้าหมายทั้งหมด จึงต่ำกว่า) | นับการคัดกรองที่หน่วยบริการในอำเภอเท่านั้น HDC จังหวัดนับทุกหน่วยในจังหวัด",
    ),
  },
  KPI04: {
    code: "CAVITY_FREE",
    feasibility: mapped(
      "B = เด็กไทยอายุ 0–5 ปี (ณ 1 ม.ค.) ในอำเภอ ที่ได้ตรวจช่องปากครั้งแรกของปีงบโดยทันตบุคลากร | A = ใน B ที่ไม่มีฟันผุและไม่ถอนฟัน (DCARIES = 0, DEXTRACT = 0) | นิยามรายงาน HDC s_dental_0_12_cavity_free นับการตรวจที่หน่วยบริการในอำเภอเท่านั้น",
    ),
  },
  "KPI07.1": {
    code: "DMC",
    feasibility: mapped(
      "B = คนไทยอายุ 35 ปีขึ้นไปในอำเภอ ยังไม่ป่วยเบาหวาน ที่คัดกรองแล้วสงสัยป่วย (น้ำตาลขณะอดอาหาร ≥ 126) 1 ต.ค.–30 มิ.ย. | A = ใน B ที่ตรวจ FPG ทางห้องปฏิบัติการ (LABFU 0531002) หลังวันคัดกรอง ถึง 30 ก.ย. ที่หน่วยใดก็ได้ | นิยาม HDC 2.1 (KPI Template 6.1)",
    ),
  },
  "KPI07.2": {
    code: "HTC",
    feasibility: mapped(
      "B = คนไทยอายุ 35 ปีขึ้นไปในอำเภอ ยังไม่ป่วยความดันโลหิตสูง ที่คัดกรองแล้วสงสัยป่วย (ค่าเฉลี่ย 140–179 / 90–109) 1 ต.ค.–30 มิ.ย. | A = ใน B ที่วัดความดันที่หน่วยบริการ (SERVICE) หลังวันคัดกรอง ถึง 30 ก.ย. | นิยาม HDC 2.2 (KPI Template 6.2) แต่ไม่รวมการวัดความดันที่บ้าน (HBPM) ที่นิยามนับเป็นการยืนยันได้ ผล HDC จึงอาจต่ำกว่าผลจังหวัด",
      "differs",
    ),
  },
  "KPI15.1": {
    code: "STEMI",
    loginOnly: true,
    feasibility: mapped(
      "B = ครั้งการเจ็บป่วย STEMI (I21.0–I21.3) ที่รับไว้ ส่งต่อ เสียชีวิต มาโดย EMS หรือรับส่งต่อ ที่หน่วยบริการในอำเภอ | A = เสียชีวิตที่หน่วยบริการในอำเภอภายใน 28 วัน ไม่รวมเสียชีวิตหลังส่งต่อ | จำนวนน้อยอาจระบุตัวผู้ป่วยได้ ผล HDC จึงแสดงเฉพาะในรายละเอียดเมื่อเข้าสู่ระบบ และไม่นับในการ์ด",
    ),
  },
  "KPI26.3": {
    code: "RLU_HBA1C",
    feasibility: mapped(
      `B = ${RLU_DM} | A = ใน B ที่มีผล HbA1c อย่างน้อย 1 ครั้งในปีงบ (LABFU ทุกหน่วย) | นิยาม HDC 11.3 (KPI Template 30.3)`,
    ),
  },
  "KPI26.4": {
    code: "RLU_LDL",
    feasibility: mapped(
      `B = ${RLU_DM} | A = ใน B ที่มีผล LDL อย่างน้อย 1 ครั้งในปีงบ (LABFU ทุกหน่วย) | นิยาม HDC 11.4 (KPI Template 30.5)`,
    ),
  },
  "KPI26.5": {
    code: "RLU_CR",
    feasibility: mapped(
      `B = ${RLU_DM} | A = ใน B ที่มีผล Creatinine อย่างน้อย 1 ครั้งในปีงบ (LABFU ทุกหน่วย) | นิยาม HDC 11.5 (KPI Template 30.6)`,
    ),
  },
};

/** KPIs with HDC data on the district page that are deliberately not compared. */
const REPEAT_NOT_MAPPED = (extra: string) =>
  `HDC ของอำเภอ (${extra}) นับเป็นคน: ผู้ป่วยที่มีผลตรวจ 2 ครั้งติดกันห่างกันน้อยกว่า 90 วัน ต่อผู้ป่วยที่ได้ตรวจ แต่ตัวหารของจังหวัดมากกว่าจำนวนผู้ป่วยทั้งอำเภอ แสดงว่าจังหวัดนับเป็นครั้งการตรวจ จึงไม่นำมาเทียบ | แสดงผลที่จังหวัดรายงาน`;

const NOT_MAPPED: Readonly<Record<string, string>> = {
  KPI11:
    "HDC ของอำเภอมีผู้ป่วยไตเรื้อรังระยะ 5 รายใหม่จากการวินิจฉัย N18.5 ครั้งแรก (ตัวชี้วัดเพิ่มเติม อ.5) แต่นิยามของจังหวัด (KPI Template) ใช้ผล eGFR จึงไม่นำมาเทียบ | แสดงผลที่จังหวัดรายงาน",
  "KPI26.1": REPEAT_NOT_MAPPED("ตัวชี้วัดเพิ่มเติม อ.6 HbA1c ซ้ำ"),
  "KPI26.2": REPEAT_NOT_MAPPED("ตัวชี้วัดเพิ่มเติม อ.7 LDL ซ้ำ"),
  "KPI26.6": REPEAT_NOT_MAPPED("ตัวชี้วัดเพิ่มเติม อ.8 Cholesterol ซ้ำ ผู้ป่วยความดันโลหิตสูง"),
  "KPI26.7": REPEAT_NOT_MAPPED("ตัวชี้วัดเพิ่มเติม อ.9 Triglycerides ซ้ำ ผู้ป่วยความดันโลหิตสูง"),
};

const PROVINCE_ONLY: PhsFeasibility = {
  group: "C",
  comparability: "none",
  population: null,
  definition: "ยังไม่ได้คำนวณจาก HDC ในหน้านี้ แสดงผลที่จังหวัดรายงาน",
};

/** Feasibility of a PHS-KPI on /district (buildRows). */
export function districtFeasibilityOf(id: string): PhsFeasibility {
  const source = PHS_DISTRICT_SOURCES[id];
  if (source) return source.feasibility;
  const reason = NOT_MAPPED[id];
  return reason
    ? { group: "B", comparability: "none", population: null, definition: reason }
    : PROVINCE_ONLY;
}

/** Extra district indicators (not compared with a PHS-KPI), numbered อ.1–อ.9 in this order. */
export const DISTRICT_EXTRA_CODES = [
  "DM",
  "HT",
  "CX",
  "BR",
  "CKD5",
  "RLU_HBA1C_REPEAT",
  "RLU_LDL_REPEAT",
  "RLU_CHOL_REPEAT",
  "RLU_TG_REPEAT",
] as const satisfies readonly DistrictKpiCode[];
export type DistrictExtraCode = (typeof DISTRICT_EXTRA_CODES)[number];
