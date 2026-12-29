import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageViewAudit } from "@/components/audit/PageViewAudit";
import { DeptHeader } from "@/components/dept/DeptHeader";
import { EyeDashboard } from "@/components/dept/eye/EyeDashboard";
import { FiscalYearSuspense } from "@/components/kpi/FiscalYearSuspense";

export const metadata = {
  title: "คลินิกตา | Dashboard แผนก | โรงพยาบาลบางระกำ KPI",
};

/**
 * /dept/eye: eye clinic dashboard. Public: visits, people, operation
 * totals (month cards, per month in the year view) and diagnoses
 * (aggregates, small-cell suppressed). Login only: operations per day of
 * the selected month, exact (EyeDailyOpsSection; anonymous payload holds
 * none), revenue, expenses, net (EyeFinanceSection). Expense lines with person names:
 * department-finance permission (src/lib/dept/expense.ts).
 * Definitions: docs/kpi/dept-eye.md.
 */
export default function DeptEyePage(props: PageProps<"/dept/eye">) {
  return (
    <>
      <DeptHeader
        title="Dashboard แผนก — คลินิกตา"
        note="ยอดตรวจและวินิจฉัย การผ่าตัดต้อเนื้อ / ต้อกระจก รายได้และรายจ่ายของคลินิก"
      />
      <main className="mx-auto -mt-8 w-full max-w-6xl flex-1 space-y-4 px-4 pb-8 sm:px-6">
        <PageViewAudit path="/dept/eye" searchParams={props.searchParams} />
        <Link
          href="/dept"
          className="inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1 text-xs font-medium text-brand-800 shadow-sm hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:text-brand-100 dark:hover:bg-brand-900/40"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Dashboard แผนก
        </Link>
        <FiscalYearSuspense searchParams={props.searchParams}>
          <EyeDashboard searchParams={props.searchParams} />
        </FiscalYearSuspense>
      </main>
    </>
  );
}
