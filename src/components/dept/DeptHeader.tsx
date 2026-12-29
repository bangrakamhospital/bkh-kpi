import Image from "next/image";
import { HeaderAuth } from "@/components/auth/HeaderAuth";
import { KpiTabs } from "@/components/kpi/KpiTabs";

/** Header of the /dept pages (same layout as the other KPI pages). */
export function DeptHeader({ title, note }: { title: string; note: string }) {
  return (
    <header className="bg-linear-to-r from-brand-700 via-brand-800 to-brand-900 pb-12 pt-5 text-white">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-3 px-4 sm:flex-nowrap sm:px-6">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white p-1">
          <Image src="/logo.png" alt="โลโก้โรงพยาบาล" width={32} height={32} className="h-8 w-8 object-contain" />
        </span>
        <div className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] sm:basis-0">
          <p className="text-base font-bold tracking-wide text-brand-100">โรงพยาบาลบางระกำ KPI</p>
          <h1 className="mt-0.5 text-sm font-semibold leading-5">{title}</h1>
          <p className="text-xs text-brand-100">{note}</p>
        </div>
        <HeaderAuth />
      </div>
      <div className="mx-auto mt-4 w-full max-w-6xl px-4 sm:px-6">
        <KpiTabs />
      </div>
    </header>
  );
}
