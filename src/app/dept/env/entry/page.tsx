import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";
import { PageViewAudit } from "@/components/audit/PageViewAudit";
import { RequireLogin } from "@/components/auth/RequireLogin";
import { DeptHeader } from "@/components/dept/DeptHeader";
import { EnvWaterEntry } from "@/components/dept/env/entry/EnvWaterEntry";
import { LoadingCard } from "@/components/erp/ui";
import { ENV_ENTRY_PATH, ENV_PATH } from "@/lib/dept/env-types";
import { todayIsoDate } from "@/lib/kpi/fiscal-year";

export const metadata = {
  title: "บันทึกข้อมูลสิ่งแวดล้อม | Dashboard แผนก | โรงพยาบาลบางระกำ KPI",
  robots: { index: false, follow: false },
};

type SearchParams = Record<string, string | string[] | undefined>;

/** `?m=YYYY-MM&d=YYYY-MM-DD` -> a valid month (≤ this month) and a day of it (≤ today). */
async function EntryLoader({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { m, d } = await searchParams;
  await connection();
  const today = todayIsoDate();
  const thisMonth = today.slice(0, 7);
  const month = typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) && m >= "2015-01" && m <= thisMonth ? m : thisMonth;
  const maxDay = month === thisMonth ? today : null;
  let day = typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && d.startsWith(month) ? d : null;
  if (day && (Number.isNaN(Date.parse(`${day}T00:00:00Z`)) || (maxDay && day > maxDay))) day = null;
  return <EnvWaterEntry initialMonth={month} initialDay={day ?? maxDay ?? `${month}-01`} today={today} />;
}

/**
 * /dept/env/entry: daily forms of the environment staff (phase 1: water).
 * Login required (LOGIN_REQUIRED_PAGES + proxy, RequireLogin here); the
 * edit rights (ERP recorder / unit_head of the section's org_unit, or
 * ERP admin) are enforced by /api/dept/env/* on every call.
 */
export default function DeptEnvEntryPage(props: PageProps<"/dept/env/entry">) {
  return (
    <>
      <DeptHeader
        title="Dashboard แผนก — บันทึกข้อมูลสิ่งแวดล้อม"
        note="เจ้าหน้าที่ประปา: คุณภาพน้ำ ระบบบำบัดน้ำเสีย มาตรวัดน้ำ เครื่องสูบน้ำ"
      />
      <main className="mx-auto -mt-8 w-full max-w-3xl flex-1 space-y-4 px-4 pb-8 sm:px-6">
        <PageViewAudit path={ENV_ENTRY_PATH} searchParams={props.searchParams} />
        <Link
          href={ENV_PATH}
          className="inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1 text-xs font-medium text-brand-800 shadow-sm hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:text-brand-100 dark:hover:bg-brand-900/40"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Dashboard สิ่งแวดล้อม
        </Link>
        <Suspense fallback={<LoadingCard />}>
          <RequireLogin path={ENV_ENTRY_PATH} searchParams={props.searchParams}>
            <EntryLoader searchParams={props.searchParams} />
          </RequireLogin>
        </Suspense>
      </main>
    </>
  );
}
