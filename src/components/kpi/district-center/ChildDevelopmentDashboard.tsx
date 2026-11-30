import { connection } from "next/server";
import { getDistrictDspm } from "@/lib/kpi/district";
import { HDC_MIN_FISCAL_YEAR } from "@/lib/kpi/district-areas";
import { fiscalYearOf, todayIsoDate } from "@/lib/kpi/fiscal-year";
import type { DistrictDspmResult } from "@/lib/kpi/types";
import { DistrictDspmTable } from "../DistrictDspmTable";
import { formatNumber } from "../format";
import {
  AlertBox,
  CenterDataHeader,
  NoDataNotice,
  parseFiscalYear,
  SummaryCard,
  type Param,
} from "./center-shared";

const BASE = "/district/center/child-development";
const href = (fy: number): string => `${BASE}?fy=${fy}`;
const TITLE = "พัฒนาการเด็ก";

export async function ChildDevelopmentDashboard({
  searchParams,
}: {
  searchParams: Promise<{ fy?: Param }>;
}) {
  const params = await searchParams;
  await connection();
  const maxYear = fiscalYearOf(todayIsoDate());
  const parsedFy = parseFiscalYear(params.fy, maxYear);

  if (parsedFy.error) {
    return (
      <div className="space-y-4">
        <AlertBox message={parsedFy.error} />
        <CenterDataHeader
          title={TITLE}
          fiscalYear={maxYear}
          dataAsOf={null}
          maxYear={maxYear}
          buildHref={href}
        />
      </div>
    );
  }

  let result: DistrictDspmResult;
  try {
    result = await getDistrictDspm(parsedFy.year);
  } catch {
    return (
      <div className="space-y-4">
        <AlertBox message="ไม่สามารถโหลดข้อมูลพัฒนาการเด็กได้ในขณะนี้ กรุณาลองใหม่ภายหลัง" />
        <CenterDataHeader
          title={TITLE}
          fiscalYear={parsedFy.year}
          dataAsOf={null}
          maxYear={maxYear}
          buildHref={href}
        />
      </div>
    );
  }

  const { district } = result;
  const empty = district.screened === 0;

  return (
    <div className="space-y-4">
      <CenterDataHeader
        title={result.name}
        fiscalYear={result.fiscalYear}
        dataAsOf={result.dataAsOf}
        maxYear={maxYear}
        buildHref={href}
      />

      {empty && result.fiscalYear > HDC_MIN_FISCAL_YEAR && (
        <NoDataNotice tryHref={href(HDC_MIN_FISCAL_YEAR)} />
      )}

      {/* The table already shows target / screened / suspected / followed /
          normal; these cards add only the follow-up outcomes it leaves to a
          footnote. */}
      <section
        aria-label="เด็กที่ต้องติดตาม"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        <SummaryCard
          title="รอติดตาม (ยังอยู่ใน 30 วัน)"
          value={`${formatNumber(district.waiting)} คน`}
          sub="สงสัยล่าช้า ยังไม่ได้ติดตามและยังไม่เกินกำหนด"
        />
        <SummaryCard
          title="ติดตามไม่ได้ใน 30 วัน"
          value={`${formatNumber(district.lost)} คน`}
          sub="สงสัยล่าช้า ไม่มีการติดตามหลังครบ 30 วัน"
        />
        <SummaryCard
          title="ยังล่าช้าหลังติดตาม"
          value={`${formatNumber(district.delayedAfter)} คน`}
          sub="ติดตามแล้วยังไม่สมวัย (ส่งต่อ)"
        />
      </section>

      <DistrictDspmTable result={result} />

      <p className="text-xs text-zinc-600 dark:text-zinc-400">
        หมายเหตุ: {result.note}
      </p>
    </div>
  );
}
