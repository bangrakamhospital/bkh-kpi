import { Suspense } from "react";
import { connection } from "next/server";
import { DashboardSkeleton } from "@/components/kpi/DashboardSkeleton";
import { ClinicAlert, FiscalYearError } from "@/components/kpi/clinic/FiscalYearBar";
import { EYE_MIN_FISCAL_YEAR, getEyeCounts, resolveEyePeriod } from "@/lib/kpi/dept-eye";
import type { EyeCounts } from "@/lib/kpi/dept-eye-types";
import { fiscalYearOf, todayIsoDate } from "@/lib/kpi/fiscal-year";
import { SUPPRESSION_NOTE } from "../format";
import { EyeCountCards, EyeDxTable, EyeDxTrendTable, EyeOpsChart, EyeVisitsChart } from "./EyeCountPanels";
import { EyeDailyOpsSection, EyeDailyOpsSkeleton } from "./EyeDailyOpsSection";
import { EyeFinanceSection } from "./EyeFinanceSection";
import { EYE_PATH, EyePeriodBar } from "./EyePeriodBar";

type Param = string | string[] | undefined;

/**
 * Body of /dept/eye. Counts are public (small-cell suppressed on the
 * server); operations per day (month view) and the finance part render
 * only for an approved login (each in its own Suspense, session check
 * before any query).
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
          <p className="-mt-2 text-xs text-zinc-600 dark:text-zinc-400">{SUPPRESSION_NOTE}</p>
          <div className="grid gap-4 lg:grid-cols-2">
            <EyeVisitsChart c={counts} />
            {counts.opsBuckets ? (
              <EyeOpsChart
                period={counts.period}
                granularity={counts.granularity}
                buckets={counts.opsBuckets}
                pterygium={counts.pterygium}
                cataract={counts.cataract}
              />
            ) : (
              <Suspense fallback={<EyeDailyOpsSkeleton />}>
                <EyeDailyOpsSection period={period} />
              </Suspense>
            )}
          </div>
          <div className="space-y-4">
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
