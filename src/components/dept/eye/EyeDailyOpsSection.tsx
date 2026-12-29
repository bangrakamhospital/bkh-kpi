import { ClinicAlert } from "@/components/kpi/clinic/FiscalYearBar";
import { hasApprovedSession } from "@/lib/auth/guard";
import { loginRedirectPath } from "@/lib/auth/protected-paths";
import { getEyeDailyOps } from "@/lib/kpi/dept-eye";
import type { EyeDailyOps, EyePeriod } from "@/lib/kpi/dept-eye-types";
import { EyeDailyOpsLocked, EyeOpsChart } from "./EyeCountPanels";
import { eyeHref } from "./EyePeriodBar";

/**
 * Operations per day of the selected month: login only (same check as
 * EyeFinanceSection). Without an approved session only a login prompt is
 * rendered and getEyeDailyOps never runs, so no per-day operation count
 * reaches the HTML / RSC payload. With a session: exact counts (not
 * suppressed). Must sit inside its own <Suspense> (reads the session
 * cookie) and outside any "use cache" scope. Month view only.
 */
export async function EyeDailyOpsSection({ period }: { period: EyePeriod }) {
  if (!(await hasApprovedSession())) {
    return (
      <EyeDailyOpsLocked
        period={period}
        loginHref={loginRedirectPath(eyeHref(period.fiscalYear, period.month))}
      />
    );
  }

  let ops: EyeDailyOps;
  try {
    ops = await getEyeDailyOps(period);
  } catch {
    return <ClinicAlert>ไม่สามารถโหลดจำนวนผ่าตัดรายวันได้ในขณะนี้ กรุณาลองใหม่ภายหลัง</ClinicAlert>;
  }
  return (
    <EyeOpsChart
      period={period}
      granularity="day"
      buckets={ops.buckets}
      pterygium={ops.pterygium}
      cataract={ops.cataract}
      loginOnly
    />
  );
}

/** Suspense fallback of EyeDailyOpsSection (same card frame, no data). */
export function EyeDailyOpsSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-w-0 rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm dark:border-zinc-800"
    >
      <p className="text-xs font-medium text-brand-800 dark:text-brand-100">กำลังโหลดจำนวนผ่าตัดรายวัน…</p>
      <div className="mt-3 h-48 animate-pulse rounded-lg bg-brand-50 dark:bg-brand-900/40" />
    </div>
  );
}
