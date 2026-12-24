/**
 * Display rows of the extra district indicators (HDC, not compared with a
 * PHS-KPI) on /district, numbered อ.1–อ.5: DM / HT / CX / BR screening
 * and CKD5 new cases. Pure and
 * server-safe; the page builds these on the server from the district
 * results (whose tambon / village rows never reach the client here; the
 * popup loads its own breakdown when opened).
 */
import {
  DISTRICT_ONLY_RATIO_INDICATORS,
  meetsTarget,
  targetOperatorSign,
} from "@/lib/kpi/screening-indicators";
import type { DistrictExtraResult } from "@/lib/kpi/phs/district";
import { INDICATOR_ROWS } from "../indicator-rows";
import { numeratorLabel } from "../district-codes";
import type { PhsExtraRow } from "./screening-links";

const LOAD_ERROR = "ไม่สามารถดึงข้อมูลจาก HDC ได้";

const CKD5_NOT_COMPARABLE =
  "ข้อมูลปีก่อนไม่พอ (HDC ไม่มีแฟ้มวินิจฉัยของปีงบก่อนหน้า) จึงยังไม่ประเมิน";

const CX_CUMULATIVE_NOTE = "สะสม หญิง 30–60 ปี เป้า 70% — ต่างจาก PPFS ที่นับรายปี";

export function buildDistrictExtraRows(extras: readonly DistrictExtraResult[]): PhsExtraRow[] {
  return extras.map((x, i): PhsExtraRow => {
    const cfg = INDICATOR_ROWS.find((r) => r.code === x.code);
    const base = {
      no: i + 1,
      code: x.code,
      title:
        cfg?.title ??
        (x.code in DISTRICT_ONLY_RATIO_INDICATORS
          ? DISTRICT_ONLY_RATIO_INDICATORS[x.code as keyof typeof DISTRICT_ONLY_RATIO_INDICATORS].shortName
          : x.code),
      village: null,
    };
    if (x.code === "CKD5") {
      const r = x.result;
      const rate = r?.district.reductionPercent ?? null;
      return {
        ...base,
        subtitle: "ประชากรในอำเภอ (ทะเบียน 1, 3) วินิจฉัย N18.5 ครั้งแรก",
        criteria: r ? `${targetOperatorSign(r.targetOperator)} ${r.targetPercent}%` : "-",
        periodLabel: "",
        note: r && !r.previousYearComparable ? CKD5_NOT_COMPARABLE : null,
        a: r?.district.currentCases ?? 0,
        b: r?.district.previousCases ?? 0,
        rate,
        status: r && rate !== null ? (meetsTarget(rate, r.targetPercent, r.targetOperator) ? "pass" : "fail") : "pending",
        error: r ? null : (x.error ?? LOAD_ERROR),
        definition: r
          ? `B = ${r.population} ที่เป็นรายใหม่ในปีงบก่อนหน้าทั้งปี | A = รายใหม่ในปีงบนี้ | อัตรา = (B − A) / B × 100 (ลดลง)`
          : undefined,
      };
    }
    const r = x.result;
    const usable = r !== null && r.district.denominator > 0;
    return {
      ...base,
      subtitle: r?.population ?? cfg?.subtitle ?? "",
      criteria: r ? `${targetOperatorSign(r.targetOperator)} ${r.targetPercent}%` : "-",
      periodLabel: "",
      note: x.code === "CX" ? CX_CUMULATIVE_NOTE : null,
      a: r?.district.numerator ?? 0,
      b: r?.district.denominator ?? 0,
      rate: usable ? r.district.percent : null,
      status: usable ? (meetsTarget(r.district.percent, r.targetPercent, r.targetOperator) ? "pass" : "fail") : "pending",
      error: r ? null : (x.error ?? LOAD_ERROR),
      definition: r ? `B = ${r.population} | A = ${numeratorLabel(x.code)}` : undefined,
    };
  });
}
