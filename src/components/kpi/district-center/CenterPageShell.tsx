import Image from "next/image";
import { PageViewAudit } from "@/components/audit/PageViewAudit";
import { HeaderAuth } from "@/components/auth/HeaderAuth";
import { RequireLogin } from "@/components/auth/RequireLogin";
import { DistrictSubNav } from "@/components/kpi/DistrictSubNav";
import { FiscalYearSuspense } from "@/components/kpi/FiscalYearSuspense";
import { KpiTabs } from "@/components/kpi/KpiTabs";
import {
  CENTER_HOME,
  centerPage,
  type CenterPage,
} from "@/lib/kpi/district-center-items";

/** Page frame shared by every /district/center/* page. */
export function CenterPageShell({
  href,
  searchParams,
  children,
}: {
  href: CenterPage["href"] | typeof CENTER_HOME;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  children: React.ReactNode;
}) {
  const page = href === CENTER_HOME ? null : centerPage(href);
  const title = page ? page.title : "ศูนย์ข้อมูลอำเภอบางระกำ";
  const description = page
    ? page.description
    : "รวมแดชบอร์ดตามรายการตรวจรับ แต่ละข้อเปิดดูได้โดยตรง ข้อมูลจากฐาน HDC อำเภอ (43 แฟ้ม)";

  return (
    <>
      <header className="bg-linear-to-r from-brand-700 via-brand-800 to-brand-900 pb-12 pt-5 text-white">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-3 px-4 sm:flex-nowrap sm:px-6">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white p-1">
            <Image src="/logo.png" alt="โลโก้โรงพยาบาล" width={32} height={32} className="h-8 w-8 object-contain" />
          </span>
          <div className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] sm:basis-0">
            <p className="text-base font-bold tracking-wide text-brand-100">
              โรงพยาบาลบางระกำ KPI
            </p>
            <h1 className="mt-0.5 text-sm font-semibold leading-5">
              {title}
              {page && (
                <span className="ml-2 text-xs font-normal text-brand-100/80">
                  TOR ข้อ {page.no}
                </span>
              )}
            </h1>
            <p className="text-xs text-brand-100">{description}</p>
          </div>
          <HeaderAuth />
        </div>
        <div className="mx-auto mt-4 w-full max-w-6xl px-4 sm:px-6">
          <KpiTabs />
        </div>
        <div className="mx-auto mt-3 w-full max-w-6xl px-4 sm:px-6">
          <DistrictSubNav />
        </div>
      </header>
      <main className="mx-auto -mt-8 w-full max-w-6xl flex-1 px-4 pb-8 sm:px-6">
        <PageViewAudit path={href} searchParams={searchParams} />
        <FiscalYearSuspense searchParams={searchParams}>
          <RequireLogin path={href} searchParams={searchParams}>
            {children}
          </RequireLogin>
        </FiscalYearSuspense>
      </main>
    </>
  );
}
