import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageViewAudit } from "@/components/audit/PageViewAudit";
import { DeptHeader } from "@/components/dept/DeptHeader";
import { EnvDashboard } from "@/components/dept/env/EnvDashboard";
import { FiscalYearSuspense } from "@/components/kpi/FiscalYearSuspense";

export const metadata = {
  title: "สิ่งแวดล้อม | Dashboard แผนก | โรงพยาบาลบางระกำ KPI",
};

/**
 * /dept/env: environment dashboard (phase 1 = water supply / wastewater).
 * Public: daily water-quality values vs normal range, wastewater log
 * totals, meter usage, pump hours. Login only: staff names + problems
 * text. Entry: /dept/env/entry. Definitions: docs/kpi/dept-env.md.
 */
export default function DeptEnvPage(props: PageProps<"/dept/env">) {
  return (
    <>
      <DeptHeader
        title="Dashboard แผนก — สิ่งแวดล้อม (Env)"
        note="คุณภาพน้ำประปา/น้ำทิ้ง ระบบบำบัดน้ำเสีย มาตรวัดน้ำ เครื่องสูบน้ำ (เจ้าหน้าที่ประปา) และขยะมูลฝอย (เจ้าหน้าที่รักษาความสะอาด)"
      />
      <main className="mx-auto -mt-8 w-full max-w-6xl flex-1 space-y-4 px-4 pb-8 sm:px-6">
        <PageViewAudit path="/dept/env" searchParams={props.searchParams} />
        <Link
          href="/dept"
          className="inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1 text-xs font-medium text-brand-800 shadow-sm hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:text-brand-100 dark:hover:bg-brand-900/40"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Dashboard แผนก
        </Link>
        <FiscalYearSuspense searchParams={props.searchParams}>
          <EnvDashboard searchParams={props.searchParams} />
        </FiscalYearSuspense>
      </main>
    </>
  );
}
