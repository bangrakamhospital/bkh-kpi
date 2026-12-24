import type { CenterIndicatorDef } from "@/lib/kpi/district-center-types";

/**
 * Indicators of /district/center/vaccine (checklist item 6): one per
 * vaccine x age cohort (same cohorts / codes as EPI_AGE_COHORTS /
 * EPI_DOSE, without ป.6) plus "complete for age". Client-safe constants;
 * the caveats (share of children due before the HDC data start) depend on
 * the fiscal year and are added by ./district-center.ts. Rules:
 * docs/kpi/district-center.md.
 *
 * Order = least affected by the missing history first: the shorter the
 * time from due age to cohort birthday, the more doses fall after Oct
 * 2025. This lag is the same every year. "Complete" needs all doses, so
 * it comes last.
 *
 * Goals (>= 90%, MMR >= 95%): กรมควบคุมโรค กองโรคป้องกันด้วยวัคซีน,
 * "ผลการสำรวจความครอบคลุมการได้รับวัคซีนพื้นฐาน ปี 2561" (read in full)
 * https://ddc.moph.go.th/uploads/files/09f76ef981ed953a6687ff5ed551af6e.pdf
 * Not confirmed for the current fiscal year. That page has no goal for
 * "complete for age" (null).
 */

export type VaccineCohortYears = 1 | 2 | 3 | 5;

export interface VaccineIndicator extends CenterIndicatorDef {
  years: VaccineCohortYears;
  /** Result column prefix of DISTRICT_VACCINE_SQL. */
  column: string;
}

/** Shown in the page warnings next to the goals. */
export const VACCINE_GOAL_NOTE =
  "เส้นเป้าหมาย (ร้อยละ 90, MMR ร้อยละ 95) อ้างอิงผลสำรวจความครอบคลุมวัคซีนพื้นฐาน ปี 2561 ของกรมควบคุมโรค ยังไม่ยืนยันว่าเป็นเกณฑ์ของปีงบนี้ ส่วน \"ครบทุกวัคซีนตามอายุ\" ไม่มีเกณฑ์ในเอกสารนี้";

const groupName = (years: VaccineCohortYears) => `ครบอายุ ${years} ปี`;

const targetText = (years: VaccineCohortYears) =>
  `เป้าหมาย: เด็กไทยในเขตที่อายุครบ ${years} ปีในช่วง 1 ต.ค. ถึงวันที่ข้อมูล`;

/** [years, column, name, dose as counted, goal] in display order. */
const DOSES: readonly (readonly [
  VaccineCohortYears,
  string,
  string,
  string,
  number,
])[] = [
  [1, "mmr1", "MMR เข็ม 1", "MMR เข็ม 1 (รหัส 061 หรือ 076)", 95],
  [1, "dtp_hb3", "DTP-HB-Hib เข็ม 3", "DTP-HB-Hib3 หรือ DTP-HB3 (รหัส D23 หรือ 093)", 90],
  [1, "opv3", "OPV ครั้งที่ 3", "OPV3 (รหัส 083)", 90],
  [2, "dtp4", "DTP กระตุ้น 1 (เข็ม 4)", "DTP4 (รหัส 034)", 90],
  [2, "opv4", "OPV ครั้งที่ 4", "OPV4 (รหัส 084)", 90],
  [3, "je2", "JE ครั้งที่ 2", "JE เชื้อเป็น 2 หรือ JE เชื้อตาย 2 (รหัส J12 หรือ 052)", 90],
  [1, "ipv", "IPV อย่างน้อย 1 เข็ม", "IPV1 หรือ IPV2 (รหัส I11 หรือ I12)", 90],
  [1, "bcg", "BCG", "BCG (รหัส 010)", 90],
  [1, "hbv1", "ตับอักเสบบี แรกเกิด", "HBV1 (รหัส 041)", 90],
  [2, "je1", "JE ครั้งที่ 1", "JE เชื้อเป็น 1 หรือ JE เชื้อตาย 1 (รหัส J11 หรือ 051)", 90],
  [5, "dtp5", "DTP กระตุ้น 2 (เข็ม 5)", "DTP5 (รหัส 035)", 90],
  [5, "opv5", "OPV ครั้งที่ 5", "OPV5 (รหัส 085)", 90],
  [3, "mmr2", "MMR เข็ม 2 (เด็กอายุครบ 3 ปี)", "MMR เข็ม 2 (รหัส 073)", 95],
];

const COMPLETE: readonly (readonly [VaccineCohortYears, string])[] = [
  [1, "BCG, HBV1, DTP-HB-Hib3, OPV3, IPV และ MMR1"],
  [2, "JE1, DTP4 และ OPV4"],
  [3, "MMR2 และ JE2"],
  [5, "DTP5 และ OPV5"],
];

export const VACCINE_INDICATORS: readonly VaccineIndicator[] = [
  ...DOSES.map(
    ([years, column, name, dose, targetPercent], i): VaccineIndicator => ({
      code: `VAX${years}_${column.toUpperCase()}`,
      years,
      column,
      kind: "coverage",
      order: i + 1,
      name,
      group: groupName(years),
      condition: `${targetText(years)} · ทำแล้ว: มี ${dose} ในแฟ้ม EPI ของหน่วยใดก็ได้ ตั้งแต่วันเกิดถึงวันที่ข้อมูล`,
      unit: "คน",
      targetPercent,
      caveat: null,
    }),
  ),
  ...COMPLETE.map(
    ([years, doses], i): VaccineIndicator => ({
      code: `VAX${years}_COMPLETE`,
      years,
      column: "complete",
      kind: "coverage",
      order: DOSES.length + i + 1,
      name: `ครบทุกวัคซีนของอายุ ${years} ปี`,
      group: groupName(years),
      condition: `${targetText(years)} · ทำแล้ว: มีครบทุกรายการ คือ ${doses}`,
      unit: "คน",
      targetPercent: null,
      caveat: null,
    }),
  ),
];
