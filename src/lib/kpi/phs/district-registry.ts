/**
 * PHS-KPI on /district: the provincial district-level KPIs that the district
 * HDC database (`sub_hdc`, 43 files, every unit of the 11 tambons) can
 * compute, and the HDC definition of each. Pure data, safe for server and
 * client. Only these KPIs are listed on /district; the others (assessments,
 * other systems, or no usable data in the 43 files) are left out and only
 * counted in a note. Definitions, verification and figures:
 * docs/kpi/phs-kpi-district.md.
 *
 * Two kinds of source:
 *  - "breakdown": an indicator of the old district page (DistrictKpiCode)
 *    with a tambon / village breakdown in the popup;
 *  - "total": a district total only (`src/lib/kpi/sql/hdc-phs.ts`).
 */
import type { HdcPhsKey } from "@/lib/kpi/sql/hdc-phs";
import type { DistrictKpiCode } from "@/lib/kpi/types";
import type { PhsFeasibility } from "./registry";

interface SourceBase {
  feasibility: PhsFeasibility;
}

export type PhsDistrictSource = SourceBase &
  (
    | {
        kind: "breakdown";
        /** District indicator (HDC) of the result and of the popup breakdown. */
        code: DistrictKpiCode;
        /**
         * Small numbers (deaths): no figure without login; with login the
         * page shows the total and the popup the login-only panel.
         */
        loginOnly?: boolean;
      }
    | { kind: "total"; key: HdcPhsKey }
  );

const HDC_SCOPE =
  "ทั้งอำเภอบางระกำ 11 ตำบล จากฐาน HDC (43 แฟ้ม) ของอำเภอ ข้อมูลล่าช้าตามการส่งของแต่ละหน่วยบริการ และไม่มีบริการที่ได้รับนอกอำเภอ";

const RESIDENTS =
  "ผู้อาศัยในอำเภอ (PERSON ทะเบียน 1, 3 ยังมีชีวิต บ้านอยู่ในหมู่บ้านของอำเภอ นับคนไม่ซ้ำ)";

function hdc(
  comparability: "direct" | "close",
  definition: string,
  caveat?: string,
): PhsFeasibility {
  return {
    group: "A",
    comparability,
    population: "district",
    definition: `${HDC_SCOPE} | ${definition}`,
    ...(caveat ? { caveat } : {}),
  };
}

const OUTSIDE = "ไม่รวมบริการนอกอำเภอ";

const RLU_DM =
  "ผู้ป่วยเบาหวาน (แฟ้ม CHRONIC E10–E14 ยังรักษาอยู่) ที่อาศัยในอำเภอ (ทะเบียน 1, 3)";

const REPEAT_RULE =
  "1 ครั้ง = ผลตรวจที่เป็นตัวเลข 1 รายการต่อหน่วยบริการ คน และวัน (LABFU ของหน่วยบริการในอำเภอ) | ตรวจซ้ำ = ห่างจากครั้งก่อนหน้าของคนเดียวกัน (หน่วยใดก็ได้) 1–89 วัน ดูย้อนหลังได้ 90 วันก่อนปีงบ";

/** PHS-KPI id -> district HDC source. Order = display order (by id). */
export const PHS_DISTRICT_SOURCES: Readonly<Record<string, PhsDistrictSource>> = {
  KPI02: {
    kind: "breakdown",
    code: "DSPM",
    feasibility: hdc(
      "close",
      "B = เด็กไทยในอำเภออายุครบ 9, 18, 30, 42, 60 เดือนในปีงบ ที่ได้รับการคัดกรองพัฒนาการ (ภายใน 30 วันหลังอายุครบ) | A = ใน B ที่พัฒนาการสมวัยครั้งแรก + สงสัยล่าช้าแล้วติดตามกระตุ้นได้สมวัยภายใน 30 วัน | นิยามรายงาน HDC s_childdev_specialpp นับการคัดกรองที่หน่วยบริการในอำเภอเท่านั้น ตัวหารสูงกว่าที่จังหวัดรายงาน (ยังไม่ทราบสาเหตุ)",
      "นับเฉพาะการคัดกรองในอำเภอ",
    ),
  },
  KPI04: {
    kind: "breakdown",
    code: "CAVITY_FREE",
    feasibility: hdc(
      "direct",
      "B = เด็กไทยอายุ 0–5 ปี (ณ 1 ม.ค.) ในอำเภอ ที่ได้ตรวจช่องปากครั้งแรกของปีงบโดยทันตบุคลากร | A = ใน B ที่ไม่มีฟันผุและไม่ถอนฟัน (DCARIES = 0, DEXTRACT = 0) | นิยามรายงาน HDC s_dental_0_12_cavity_free",
    ),
  },
  "KPI07.1": {
    kind: "breakdown",
    code: "DMC",
    feasibility: hdc(
      "close",
      "B = คนไทยอายุ 35 ปีขึ้นไปในอำเภอ ยังไม่ป่วยเบาหวาน ที่คัดกรองแล้วสงสัยป่วย (น้ำตาลขณะอดอาหาร ≥ 126) 1 ต.ค.–30 มิ.ย. | A = ใน B ที่ตรวจ FPG ทางห้องปฏิบัติการ (LABFU 0531002) หลังวันคัดกรอง ถึง 30 ก.ย. ที่หน่วยใดก็ได้ในอำเภอ | นิยาม HDC 2.1 (KPI Template 6.1)",
      "ไม่รวมการตรวจ FPG นอกอำเภอ",
    ),
  },
  "KPI07.2": {
    kind: "breakdown",
    code: "HTC",
    feasibility: hdc(
      "close",
      "B = คนไทยอายุ 35 ปีขึ้นไปในอำเภอ ยังไม่ป่วยความดันโลหิตสูง ที่คัดกรองแล้วสงสัยป่วย (ค่าเฉลี่ย 140–179 / 90–109) 1 ต.ค.–30 มิ.ย. | A = ใน B ที่วัดความดันที่หน่วยบริการ (SERVICE) หลังวันคัดกรอง ถึง 30 ก.ย. | นิยาม HDC 2.2 (KPI Template 6.2) แต่ไม่รวมการวัดความดันที่บ้าน (HBPM) ซึ่งอยู่ในระบบอื่น ผล HDC จึงต่ำกว่าผลจังหวัด",
      "ไม่รวมวัดความดันที่บ้าน (HBPM)",
    ),
  },
  "KPI07.3": {
    kind: "total",
    key: "DM_CONTROL",
    feasibility: hdc(
      "close",
      `B = ${RESIDENTS} ที่มีการวินิจฉัยเบาหวาน E10–E14 (CHRONIC หรือ DIAGNOSIS_OPD / IPD) ถึงวันที่ข้อมูล | A = ใน B ที่ผล HbA1c (LABFU 0531601) ครั้งสุดท้ายในปีงบ < 7 % | นับคน ไม่จำกัดอายุ (นิยามรายงาน HDC s_dm_control)`,
      OUTSIDE,
    ),
  },
  "KPI07.4": {
    kind: "total",
    key: "HT_CONTROL",
    feasibility: hdc(
      "close",
      `B = ${RESIDENTS} ที่มีการวินิจฉัยความดันโลหิตสูง I10–I15 (CHRONIC หรือ DIAGNOSIS_OPD / IPD) ถึงวันที่ข้อมูล | A = ใน B ที่วัดความดัน (SERVICE) อย่างน้อย 2 วันในปีงบ และ 2 วันสุดท้ายได้ < 140 / 90 ทั้งคู่ (วันเดียวกันหลายครั้งใช้ค่าต่ำสุดของวัน) | นิยามรายงาน HDC s_ht_control`,
      OUTSIDE,
    ),
  },
  "KPI07.5": {
    kind: "total",
    key: "DM_REMISSION",
    feasibility: hdc(
      "close",
      `B = ${RESIDENTS} ที่เป็นเบาหวาน และได้รับบริการ SPECIALPP 1I20 (ให้เข้าสู่ระยะสงบ) ในปีงบ | A = ใน B ที่ HbA1c ครั้งสุดท้ายในปีงบ < 6.5 % และเคยได้ยาเบาหวาน (DRUG_OPD ตั้งแต่ 6 เดือนก่อนปีงบ) แต่ได้ยาครั้งสุดท้ายก่อนวันตรวจ ≥ 90 วัน | ระบุยาเบาหวานจากชื่อยา (ไม่มีรหัสยามาตรฐานใน HDC)`,
      "ระบุยาเบาหวานจากชื่อยา",
    ),
  },
  KPI09: {
    kind: "total",
    key: "MMR2",
    feasibility: hdc(
      "close",
      `B = ${RESIDENTS} ที่อายุครบ 2 ปีในปีงบ (ถึงวันที่ข้อมูล) | A = ใน B ที่ได้วัคซีน MMR (EPI 073) ที่หน่วยบริการในอำเภอ ครั้งใดก็ได้ถึงวันที่ข้อมูล | วัคซีนที่ได้นอกอำเภอหรือก่อนย้ายเข้าไม่อยู่ใน HDC ของอำเภอ ผลจึงต่ำกว่าผลจังหวัด`,
      OUTSIDE,
    ),
  },
  KPI14: {
    kind: "total",
    key: "STROKE_DEATH",
    feasibility: hdc(
      "direct",
      "B = ครั้งการจำหน่ายผู้ป่วยใน (วันจำหน่ายในปีงบ) ของหน่วยบริการในอำเภอ ที่วินิจฉัยหลัก I60–I64 ไม่กรองที่อยู่ | A = ใน B ที่จำหน่ายแบบเสียชีวิต (DISCHSTATUS 9 หรือ DISCHTYPE 8, 9) ไม่นับการส่งต่อ",
    ),
  },
  "KPI15.1": {
    kind: "breakdown",
    code: "STEMI",
    loginOnly: true,
    feasibility: hdc(
      "close",
      "B = ครั้งการเจ็บป่วย STEMI (I21.0–I21.3) ที่รับไว้ ส่งต่อ เสียชีวิต มาโดย EMS หรือรับส่งต่อ ที่หน่วยบริการในอำเภอ | A = เสียชีวิตที่หน่วยบริการในอำเภอภายใน 28 วัน ไม่รวมเสียชีวิตหลังส่งต่อ | จำนวนน้อยอาจระบุตัวผู้ป่วยได้ จึงแสดงผลเฉพาะเมื่อเข้าสู่ระบบ",
      "HDC ไม่มีธงห้องฉุกเฉิน",
    ),
  },
  KPI16: {
    kind: "total",
    key: "NEONATAL_DEATH",
    feasibility: hdc(
      "close",
      "B = ทารกในแฟ้ม NEWBORN (หน่วยบริการใดก็ได้ในอำเภอ) ที่เกิดในปีงบ นับคนไม่ซ้ำ | A = ใน B ที่เสียชีวิต (แฟ้ม DEATH ของหน่วยในอำเภอ) ภายใน 28 วันหลังเกิด | อัตราต่อทารก 1,000 คน",
      "ไม่รวมการเสียชีวิตที่บันทึกนอกอำเภอ",
    ),
  },
  KPI17: {
    kind: "total",
    key: "HEARING",
    feasibility: hdc(
      "close",
      "B = ทารกที่เกิดในปีงบ ณ หน่วยบริการในอำเภอ (NEWBORN.BHOSP) | A = ใน B ที่มีหัตถการคัดกรองการได้ยิน (ICD-9-CM 95.41–95.47, 20.31) ในแฟ้ม PROCEDURE_IPD / OPD ของหน่วยในอำเภอ",
      OUTSIDE,
    ),
  },
  "KPI18.4": {
    kind: "total",
    key: "PALLIATIVE_HOME",
    feasibility: hdc(
      "close",
      "B = ผู้ป่วยที่มีรหัส Z51.5 (DIAGNOSIS_OPD / IPD ของหน่วยในอำเภอ) ในปีงบ นับคน | A = ใน B ที่ได้รับบริการนอกหน่วยบริการ (SERVICE.SERVPLACE 2) หรือเยี่ยมบ้าน (COMMUNITY_SERVICE 1A*) ตั้งแต่วันที่ได้รหัส Z51.5 ครั้งแรก",
      "เยี่ยมบ้านจาก SERVICE / COMMUNITY_SERVICE",
    ),
  },
  "KPI26.1": {
    kind: "total",
    key: "REPEAT_HBA1C",
    feasibility: hdc(
      "close",
      `นับเป็นครั้งการตรวจตามจังหวัด | B = ครั้งการตรวจ HbA1c (LABFU 0531601) ในปีงบ ของผู้ป่วยเบาหวานที่อยู่ในแฟ้ม CHRONIC E10–E14 และมีวินิจฉัย E10–E14 (DIAGNOSIS_OPD) ในปีงบ | A = ใน B ที่เป็นการตรวจซ้ำภายใน 90 วัน | ${REPEAT_RULE} | ยิ่งต่ำยิ่งดี`,
      "ปีงบ 2569 ไม่มีผลแล็บก่อน 1 ต.ค. 2568",
    ),
  },
  "KPI26.2": {
    kind: "total",
    key: "REPEAT_LDL",
    feasibility: hdc(
      "close",
      `นับเป็นครั้งการตรวจตามจังหวัด | B = ครั้งการตรวจ LDL (LABFU 0541402) ในปีงบ ของผู้ป่วยเบาหวานที่อยู่ในแฟ้ม CHRONIC E10–E14 และมีวินิจฉัย E10–E14 (DIAGNOSIS_OPD) ในปีงบ | A = ใน B ที่เป็นการตรวจซ้ำภายใน 90 วัน | ${REPEAT_RULE} | ยิ่งต่ำยิ่งดี`,
      "ปีงบ 2569 ไม่มีผลแล็บก่อน 1 ต.ค. 2568",
    ),
  },
  "KPI26.3": {
    kind: "breakdown",
    code: "RLU_HBA1C",
    feasibility: hdc(
      "close",
      `B = ${RLU_DM} | A = ใน B ที่มีผล HbA1c อย่างน้อย 1 ครั้งในปีงบ (LABFU ทุกหน่วยในอำเภอ) | นิยาม HDC 11.3 (KPI Template 30.3)`,
      "ทะเบียนเบาหวานเฉพาะผู้อาศัยในอำเภอ",
    ),
  },
  "KPI26.4": {
    kind: "breakdown",
    code: "RLU_LDL",
    feasibility: hdc(
      "close",
      `B = ${RLU_DM} | A = ใน B ที่มีผล LDL อย่างน้อย 1 ครั้งในปีงบ (LABFU ทุกหน่วยในอำเภอ) | นิยาม HDC 11.4 (KPI Template 30.5)`,
      "ทะเบียนเบาหวานเฉพาะผู้อาศัยในอำเภอ",
    ),
  },
  "KPI26.5": {
    kind: "breakdown",
    code: "RLU_CR",
    feasibility: hdc(
      "close",
      `B = ${RLU_DM} | A = ใน B ที่มีผล Creatinine อย่างน้อย 1 ครั้งในปีงบ (LABFU ทุกหน่วยในอำเภอ) | นิยาม HDC 11.5 (KPI Template 30.6)`,
      "ทะเบียนเบาหวานเฉพาะผู้อาศัยในอำเภอ",
    ),
  },
  "KPI26.6": {
    kind: "total",
    key: "REPEAT_CHOL",
    feasibility: hdc(
      "direct",
      `นับเป็นครั้งการตรวจตามจังหวัด | B = ครั้งการตรวจ Cholesterol (LABFU 0541602) ในปีงบ ของผู้มารับบริการทุกคน | A = ใน B ที่เป็นการตรวจซ้ำภายใน 90 วัน | ${REPEAT_RULE} | ยิ่งต่ำยิ่งดี`,
    ),
  },
  "KPI26.7": {
    kind: "total",
    key: "REPEAT_TG",
    feasibility: hdc(
      "close",
      `นับเป็นครั้งการตรวจตามจังหวัด | B = ครั้งการตรวจ Triglycerides (LABFU 0546602) ในปีงบ ของผู้มารับบริการทุกคน | A = ใน B ที่เป็นการตรวจซ้ำภายใน 90 วัน | ${REPEAT_RULE} | ยิ่งต่ำยิ่งดี`,
      "ตัวหารต่างจากจังหวัด (ยังไม่ทราบสาเหตุ)",
    ),
  },
};

/** KPI ids listed on /district. */
export const PHS_DISTRICT_IDS: ReadonlySet<string> = new Set(Object.keys(PHS_DISTRICT_SOURCES));

const NOT_LISTED: PhsFeasibility = {
  group: "C",
  comparability: "none",
  population: null,
  definition: "ไม่มีข้อมูลใน 43 แฟ้ม ไม่แสดงในหน้านี้",
};

/** Feasibility of a PHS-KPI on /district (buildRows). */
export function districtFeasibilityOf(id: string): PhsFeasibility {
  return PHS_DISTRICT_SOURCES[id]?.feasibility ?? NOT_LISTED;
}

/** Extra district indicators (not compared with a PHS-KPI), numbered อ.1–อ.5 in this order. */
export const DISTRICT_EXTRA_CODES = [
  "DM",
  "HT",
  "CX",
  "BR",
  "CKD5",
] as const satisfies readonly DistrictKpiCode[];
export type DistrictExtraCode = (typeof DISTRICT_EXTRA_CODES)[number];
