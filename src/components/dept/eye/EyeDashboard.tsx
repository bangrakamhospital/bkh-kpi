import { Suspense } from "react";
import { connection } from "next/server";
import { DashboardSkeleton } from "@/components/kpi/DashboardSkeleton";
import { ClinicAlert, FiscalYearError } from "@/components/kpi/clinic/FiscalYearBar";
import { EYE_MIN_FISCAL_YEAR, getEyeCounts, resolveEyePeriod } from "@/lib/kpi/dept-eye";
import type { EyeCounts } from "@/lib/kpi/dept-eye-types";
import { fiscalYearOf, todayIsoDate } from "@/lib/kpi/fiscal-year";
import { SUPPRESSION_NOTE } from "../format";
import { EyeCountCards, EyeDailyCharts, EyeDxTable, EyeDxTrendTable } from "./EyeCountPanels";
import { EyeFinanceSection } from "./EyeFinanceSection";
import { EYE_PATH, EyePeriodBar } from "./EyePeriodBar";

type Param = string | string[] | undefined;

/**
 * Body of /dept/eye. Counts are public (small-cell suppressed on the
 * server); the finance part renders only for an approved login.
 */
export async function EyeDashboard({
  searchParams,
}: {
  searchParams: Promise<{ fy?: Param; m?: Param }>;
}) {
  const { fy, m } = await searchParams;
  await connection();
  const today = todayIsoDate();
  const maxYear = fiscalYearOf(today);
  const resolved = resolveEyePeriod(fy, m, today);
  if (!resolved.ok) {
    return (
      <FiscalYearError
        error={resolved.error}
        basePath={EYE_PATH}
        minYear={EYE_MIN_FISCAL_YEAR}
        maxYear={maxYear}
      />
    );
  }
  const { period } = resolved;

  let counts: EyeCounts | null = null;
  try {
    counts = await getEyeCounts(period);
  } catch {
    counts = null;
  }

  return (
    <div className="space-y-4">
      <EyePeriodBar period={period} maxYear={maxYear} today={today} />
      {counts ? (
        <>
          <EyeCountCards c={counts} />
          <p className="-mt-2 text-xs text-zinc-600 dark:text-zinc-400">
            {SUPPRESSION_NOTE} หอผู้ป่วยตา: รับไว้ในช่วงนี้{" "}
            {counts.wardAdmissions === null ? "ปกปิด" : counts.wardAdmissions.toLocaleString("th-TH")} ราย
            {" "}ยังไม่มีรหัสผ่าตัดต้อเนื้อ/ต้อกระจก{" "}
            {counts.wardWithoutCode === null ? "ปกปิด" : counts.wardWithoutCode.toLocaleString("th-TH")} ราย
            (รอลงรหัสหรือผ่าตัดอื่น ตัวเลขผ่าตัดช่วงล่าสุดอาจเพิ่มขึ้นหลังลงรหัส)
          </p>
          <EyeDailyCharts c={counts} />
          <div className="grid gap-4 xl:grid-cols-2">
            <EyeDxTable c={counts} />
            <EyeDxTrendTable c={counts} />
          </div>
        </>
      ) : (
        <ClinicAlert>ไม่สามารถโหลดข้อมูลคลินิกตาได้ในขณะนี้ กรุณาลองใหม่ภายหลัง</ClinicAlert>
      )}
      <Suspense fallback={<DashboardSkeleton />}>
        <EyeFinanceSection period={period} />
      </Suspense>
    </div>
  );
}
