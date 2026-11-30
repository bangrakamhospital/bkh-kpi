/**
 * Vulnerable-group map (/district/center/map, checklist item 10): types,
 * group definitions and the small-cell rules on top of ./small-cell.
 * Client-safe and pure, but the suppress* functions must run on the
 * server: exact counts never leave it. Rules: docs/kpi/district-vulnerable.md.
 */

import type {
  CenterIndicatorDef,
  CenterSummary,
} from "@/lib/kpi/district-center-types";
import {
  isSmallBase,
  isSmallCell,
  suppressTambonTotals,
  type TambonCount,
} from "@/lib/kpi/small-cell";

/** The groups, in the order suppressAreaCounts() expects them. */
export const VULNERABLE_GROUP_CODES = ["ADL_HOME", "ADL_BED", "DISABLED"] as const;
export type VulnerableGroupCode = (typeof VULNERABLE_GROUP_CODES)[number];
/** The de-duplicated total exists for tambons and the district only. */
export type VulnerableCode = VulnerableGroupCode | "TOTAL";

/**
 * Did the responsible units send the source file?
 * "full" = all of them, "partial" = some (or only other units found
 * people), "none" = no data: show "ไม่มีข้อมูล" even when done is 0.
 */
export type VulnerableCoverage = "full" | "partial" | "none";

/**
 * One village unit. null = suppressed, unless its coverage is "none".
 * There are no ADL findings and no total per village, see
 * suppressVillageCounts().
 */
export interface VulnerableVillageRow {
  /** DistrictPpVillage.key. */
  key: string;
  residents: number | null;
  /** People aged 60+ with an ADL result. */
  assessed: number | null;
  adlCoverage: VulnerableCoverage;
  disabled: number | null;
  disabledCoverage: VulnerableCoverage;
}

/** null `done` with coverage other than "none" = suppressed ("ปกปิด"). */
export interface VulnerableArea {
  /** 6-digit tambon code; "6504" for the district. */
  areaCode: string;
  code: VulnerableCode;
  coverage: VulnerableCoverage;
  target: number | null;
  done: number | null;
  /** Percent; null when done / target is hidden or not comparable. */
  rate: number | null;
}

export interface VulnerableIndicatorDef extends CenterIndicatorDef {
  code: VulnerableCode;
}

/**
 * `cells` is ALWAYS empty here (a missing CenterCell means 0/0, which
 * would turn hidden or absent figures into zeros): read `villageRows`
 * and `areas`. Never add cells up, read the totals from `areas`.
 */
export interface VulnerableSummary extends CenterSummary {
  indicators: VulnerableIndicatorDef[];
  cells: [];
  villageRows: VulnerableVillageRow[];
  areas: VulnerableArea[];
  /** 5-digit units that sent the source file(s), per indicator code. */
  reportingUnits: Record<VulnerableCode, string[]>;
  /** Last DISABILITY update of each sending unit ('YYYY-MM-DD'). */
  disabilityUpdates: { hospcode: string; hospName: string; lastDate: string | null }[];
}

const ADL_CAVEAT =
  "นับเฉพาะผู้ที่มีผลประเมิน ADL ในปีงบประมาณ ผู้ที่ยังไม่ได้ประเมินไม่ถูกนับ จึงไม่ใช่ความชุกของทั้งพื้นที่";

export const VULNERABLE_INDICATORS: readonly VulnerableIndicatorDef[] = [
  {
    code: "ADL_HOME",
    kind: "finding",
    order: 1,
    name: "ผู้สูงอายุติดบ้าน",
    group: "กลุ่มเปราะบาง",
    condition:
      "คนไทยอายุ 60 ปีขึ้นไป ณ 1 ต.ค. ที่ผล ADL ครั้งล่าสุดในปีงบฯ เป็น 1B1281 (5–11 คะแนน) ต่อผู้สูงอายุที่มีผล ADL",
    unit: "คน",
    targetPercent: null,
    caveat: ADL_CAVEAT,
  },
  {
    code: "ADL_BED",
    kind: "finding",
    order: 2,
    name: "ผู้สูงอายุติดเตียง",
    group: "กลุ่มเปราะบาง",
    condition:
      "คนไทยอายุ 60 ปีขึ้นไป ณ 1 ต.ค. ที่ผล ADL ครั้งล่าสุดในปีงบฯ เป็น 1B1282 (0–4 คะแนน) ต่อผู้สูงอายุที่มีผล ADL",
    unit: "คน",
    targetPercent: null,
    caveat: ADL_CAVEAT,
  },
  {
    code: "DISABLED",
    kind: "finding",
    order: 3,
    name: "ผู้พิการ",
    group: "กลุ่มเปราะบาง",
    condition:
      "ประชากรทุกอายุที่ยังมีชีวิตและมีชื่อในแฟ้ม DISABILITY (ทะเบียนสะสม ไม่จำกัดปี) นับไม่ซ้ำคน ต่อประชากร",
    unit: "คน",
    targetPercent: null,
    caveat:
      "มีเพียงบางหน่วยที่ส่งแฟ้ม DISABILITY และบางทะเบียนไม่ได้ปรับปรุงหลายปี พื้นที่อื่นคือไม่มีข้อมูล ไม่ใช่ 0",
  },
  {
    code: "TOTAL",
    kind: "finding",
    order: 4,
    name: "รวม (ไม่นับซ้ำ)",
    group: "รวม",
    condition: "คนที่อยู่ในกลุ่มใดกลุ่มหนึ่งข้างต้นอย่างน้อย 1 กลุ่ม นับคนละ 1 ครั้ง ต่อประชากร",
    unit: "คน",
    targetPercent: null,
    caveat:
      "แสดงเฉพาะระดับตำบลและอำเภอ ไม่แสดงรายหมู่ เพราะใช้คำนวณย้อนหาจำนวนที่ปกปิดได้ และไม่รวมคนในหน่วยที่ไม่ส่งข้อมูล",
  },
];

// --- suppression ---------------------------------------------------------------

export interface VillageCount {
  key: string;
  value: number;
  /** Not published because its unit sent no file ("ไม่มีข้อมูล"). */
  unavailable: boolean;
  /** People who could be counted, when readers may know it. */
  base?: number;
}

/**
 * Village counts of ONE tambon: all or nothing (null = not published).
 * Nothing (zeros included) is published when
 *  a. the tambon total is not published,
 *  b. a village has 1-4 people, or the units without data have 1-4
 *     together (tambon total minus the published villages), or
 *  c. a populated village has a base below the tambon total. This only
 *     uses published numbers, so it reveals nothing.
 * Why it is safe, even for a reader who knows this rule: the total T is
 * 0 or >= 5. When something is withheld because of b, every village could
 * hold all T people (c), and both (1, T - 1) and (T - 1, 1) in any two
 * villages are withheld, so no village has one possible value. Hiding
 * single cells (primary + next smallest) is NOT safe for such a reader.
 *
 * Never use it for the ADL findings: homebound + bedbound <= assessed ties
 * the two groups together and the elderly page publishes the people
 * screened per village, so those are not published per village at all.
 */
export function suppressVillageCounts(
  rows: readonly VillageCount[],
  parentHidden: boolean,
): Map<string, number | null> {
  for (const { value, base } of rows) {
    if (!Number.isInteger(value) || value < 0) throw new RangeError("invalid count");
    if (base !== undefined && (!Number.isInteger(base) || base < value)) {
      throw new RangeError("invalid base");
    }
  }
  const total = rows.reduce((n, r) => n + r.value, 0);
  const unavailable = rows.reduce((n, r) => n + (r.unavailable ? r.value : 0), 0);
  const withheld =
    parentHidden ||
    isSmallCell(total) ||
    isSmallCell(unavailable) ||
    rows.some(
      (r) =>
        (!r.unavailable && isSmallCell(r.value)) ||
        (r.base !== undefined && r.base > 0 && r.base < total),
    );
  return new Map(
    rows.map((r) => [r.key, withheld || r.unavailable ? null : r.value]),
  );
}

type Suppressed = ReturnType<typeof suppressTambonTotals>;

const sumOf = (rows: readonly TambonCount[]) => rows.reduce((n, r) => n + r.done, 0);

/**
 * Tambon / district counts of the groups [homebound, bedbound, disabled]
 * and of the de-duplicated total.
 *
 * Groups: exactly suppressTambonTotals(), with the same `target` as the
 * elderly page, which publishes the two ADL groups. They are never hidden
 * further (that would protect nothing) and are treated as known.
 *
 * Total = homebound + bedbound + disabled - overlap (people with an ADL
 * finding who are also disabled). Subtracting known groups from it must
 * not give a hidden group away, so only the total gives way:
 *  - tambon: shown when its three groups are all shown and none of
 *    overlap, disabled only and ADL only is 1-4. Shown groups are 0 or
 *    >= 5, so the total is never 1-4, and a total hidden because of the
 *    overlap leaves all of 1-4 possible for it.
 *  - district: shown when the three district groups are shown, no base is
 *    1-29 (so a hidden group is never 0), the tambons without a total have
 *    no overlap at all, and the three differences are not 1-4. Whether
 *    these tambons can overlap does not depend on how big the hidden
 *    groups are, so this decision tells nothing about them.
 * The decisions use nothing but the groups' published results and the
 * overlap. Do not add a "next smallest total" rule: which total it picks
 * depends on hidden counts and reveals them.
 * Disability counts as known here even where the map shows "no data"
 * (less is published then, so this can only be safer).
 */
export function suppressAreaCounts(
  groups: readonly [
    readonly TambonCount[],
    readonly TambonCount[],
    readonly TambonCount[],
  ],
  total: readonly TambonCount[],
): { groups: [Suppressed, Suppressed, Suppressed]; total: Suppressed } {
  const [homebound, bedbound, disabled] = groups.map((rows) =>
    suppressTambonTotals(rows),
  );

  /** Difference of the total from its groups; null when a group is hidden. */
  const overlapOf = (
    sum: number,
    h: number | null | undefined,
    b: number | null | undefined,
    d: number | null | undefined,
  ): { overlap: number; safe: boolean } | null => {
    if (typeof h !== "number" || typeof b !== "number" || typeof d !== "number") {
      return null;
    }
    const overlap = h + b + d - sum;
    if (overlap < 0 || overlap > Math.min(d, h + b)) {
      throw new RangeError("total does not match its groups");
    }
    return {
      overlap,
      safe: ![overlap, d - overlap, h + b - overlap].some(isSmallCell),
    };
  };

  const tambons = new Map<string, number | null>();
  let shownTotal = 0;
  let shownGroups = 0;
  for (const { areaCode, done } of total) {
    const h = homebound.tambons.get(areaCode);
    const b = bedbound.tambons.get(areaCode);
    const d = disabled.tambons.get(areaCode);
    const shown = overlapOf(done, h, b, d)?.safe === true;
    tambons.set(areaCode, shown ? done : null);
    if (shown) {
      shownTotal += done;
      shownGroups += (h ?? 0) + (b ?? 0) + (d ?? 0);
    }
  }

  const sum = sumOf(total);
  const allGroups = groups.reduce((n, rows) => n + sumOf(rows), 0);
  const hiddenOverlap = allGroups - shownGroups - (sum - shownTotal);
  const smallBase = groups.some((rows) =>
    rows.some((r) => r.target !== undefined && isSmallBase(r.target)),
  );
  const district =
    !smallBase &&
    hiddenOverlap === 0 &&
    overlapOf(sum, homebound.district, bedbound.district, disabled.district)
      ?.safe === true
      ? sum
      : null;

  return { groups: [homebound, bedbound, disabled], total: { tambons, district } };
}
