import type { CenterIndicatorDef } from "@/lib/kpi/district-center-types";
import type {
  ElderlyDomainCode,
  ElderlyFindingCode,
} from "@/lib/kpi/sql/district-elderly-hdc";

/**
 * Indicators of /district/center/elderly (checklist item 9). Client-safe
 * constants (type-only import of the SQL file). The codes behind each
 * domain are in ./sql/district-elderly-hdc.ts; the number of units that
 * send a domain depends on the fiscal year and is added to the caveat by
 * ./district-center.ts. Rules: docs/kpi/district-center.md.
 *
 * targetPercent is null everywhere: the 90% in hdc-categories-catalog.md
 * row 6.1 is marked "ต้องทวน" (not confirmed).
 */

export interface ElderlyCoverageIndicator extends CenterIndicatorDef {
  code: ElderlyDomainCode;
  kind: "coverage";
}

export interface ElderlyFindingIndicator extends CenterIndicatorDef {
  code: ElderlyFindingCode;
  kind: "finding";
  domain: ElderlyDomainCode;
}

const TARGET_TEXT =
  "เป้าหมาย: ผู้สูงอายุไทยในเขต อายุ 60 ปีขึ้นไป ณ 1 ต.ค.";

/** [code, name, group, codes as text] in display order. */
const COVERAGE: readonly (readonly [
  ElderlyDomainCode,
  string,
  string,
  string,
])[] = [
  ["ADL", "คัดกรอง ADL", "ด้านหลัก", "1B1280–1B1282 หรือ 1B1289"],
  ["FALL", "คัดกรองภาวะหกล้ม", "ด้านหลัก", "1B1200–1B1203 หรือ 1B1209"],
  [
    "COGNITION",
    "คัดกรองความจำ/สมองเสื่อม",
    "ด้านหลัก",
    "1B1220, 1B1221, 1B1223–1B1226 หรือ 1B1229",
  ],
  ["DEPRESSION", "คัดกรองซึมเศร้า 2Q", "ด้านหลัก", "1B0280 หรือ 1B0281"],
  ["INCONTINENCE", "คัดกรองการกลั้นปัสสาวะ", "ด้านอื่น", "1B1284 หรือ 1B1285"],
  ["KNEE", "คัดกรองข้อเข่าเสื่อม", "ด้านอื่น", "1B1270–1B1272"],
  [
    "ORAL",
    "คัดกรองสุขภาพช่องปาก",
    "ด้านอื่น",
    "1B1260–1B1264 หรือ 1B1269",
  ],
  [
    "EYE",
    "คัดกรองโรคตา (อย่างน้อย 1 โรค)",
    "ด้านอื่น",
    "1B1250–1B1258 (ต้อกระจก ต้อหิน หรือจอประสาทตาเสื่อม)",
  ],
  [
    "VISION",
    "คัดกรองสายตา (ใกล้หรือไกล)",
    "ด้านอื่น",
    "1B1240–1B1245",
  ],
  ["LTC", "คัดกรองการดูแลระยะยาว", "ด้านอื่น", "1B1273–1B1275"],
  [
    "CVD",
    "คัดกรองความเสี่ยงโรคหัวใจและหลอดเลือด",
    "ด้านอื่น",
    "1B1230–1B1232, 1B1234, 1B1235 หรือ 1B1239",
  ],
];

export const ELDERLY_COVERAGE_INDICATORS: readonly ElderlyCoverageIndicator[] =
  COVERAGE.map(([code, name, group, codes], i) => ({
    code,
    kind: "coverage",
    order: i + 1,
    name,
    group,
    condition: `${TARGET_TEXT} · ทำแล้ว: มีรหัส SPECIALPP ${codes} ในปีงบ จากหน่วยใดก็ได้ (นับคนละ 1 ครั้งต่อด้าน)`,
    unit: "คน",
    targetPercent: null,
    caveat: null,
  }));

const RESULT_RULE =
  "ใช้ผลที่ระบุได้ล่าสุดในปีงบ ถ้ามีหลายผลในวันเดียวกันใช้ผลที่รุนแรงกว่า";

/** Codes of abnormal results are sent by few units (checked in FY2569). */
const FEW_RESULTS_CAVEAT =
  "รหัสผลผิดปกติมีน้อยและมาจากไม่กี่หน่วย (ตรวจปีงบ 2569) ห้ามใช้เป็นความชุก";

/** [code, domain, name, found codes, all assessable codes, caveat]. */
const FINDINGS: readonly (readonly [
  ElderlyFindingCode,
  ElderlyDomainCode,
  string,
  string,
  string,
  string | null,
])[] = [
  [
    "ADL_HOMEBOUND",
    "ADL",
    "ติดบ้าน (ADL 5–11)",
    "1B1281",
    "ADL 1B1280–1B1282",
    null,
  ],
  [
    "ADL_BEDBOUND",
    "ADL",
    "ติดเตียง (ADL 0–4)",
    "1B1282",
    "ADL 1B1280–1B1282",
    null,
  ],
  [
    "FALL_RISK",
    "FALL",
    "เสี่ยงหกล้ม",
    "1B1201–1B1203",
    "หกล้ม 1B1200–1B1203",
    FEW_RESULTS_CAVEAT,
  ],
  [
    "COGNITION_ABNORMAL",
    "COGNITION",
    "ความจำ/สมองผิดปกติ",
    "1B1221, 1B1223, 1B1225 หรือ 1B1226",
    "ความจำ 1B1220, 1B1221, 1B1223–1B1226",
    FEW_RESULTS_CAVEAT,
  ],
  [
    "DEPRESSION_POSITIVE",
    "DEPRESSION",
    "ซึมเศร้า 2Q ผิดปกติ",
    "1B0281",
    "2Q 1B0280 หรือ 1B0281",
    FEW_RESULTS_CAVEAT,
  ],
  [
    "INCONTINENCE_PROBLEM",
    "INCONTINENCE",
    "มีปัญหากลั้นปัสสาวะ",
    "1B1285",
    "1B1284 หรือ 1B1285",
    FEW_RESULTS_CAVEAT,
  ],
  [
    "KNEE_ABNORMAL",
    "KNEE",
    "ข้อเข่าผิดปกติ",
    "1B1271 หรือ 1B1272",
    "ข้อเข่า 1B1270–1B1272",
    FEW_RESULTS_CAVEAT,
  ],
];

export const ELDERLY_FINDING_INDICATORS: readonly ElderlyFindingIndicator[] =
  FINDINGS.map(([code, domain, name, found, assessed, caveat], i) => ({
    code,
    domain,
    kind: "finding",
    order: COVERAGE.length + i + 1,
    name,
    group: "ผลที่พบในผู้ที่มีผลประเมิน",
    condition: `ฐาน: ผู้สูงอายุกลุ่มเป้าหมายที่มีผลประเมินในปีงบ (${assessed}) ไม่รวมรหัส "ไม่ระบุ" · พบ: รหัส ${found} · ${RESULT_RULE}`,
    unit: "คน",
    targetPercent: null,
    caveat,
  }));
