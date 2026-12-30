import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { FiscalYearSelect } from "@/components/kpi/FiscalYearSelect";
import { formatThaiDate, formatThaiMonthShort } from "@/components/kpi/format";
import type { DeptPeriod } from "@/lib/dept/period";
import { fiscalYearRange } from "@/lib/kpi/fiscal-year";

/** `${basePath}?fy=2570&m=2026-11` (m=all = the whole fiscal year). */
export const deptPeriodHref = (basePath: string, fy: number, month: string | null) =>
  `${basePath}?fy=${fy}&m=${month ?? "all"}`;

const chipBase =
  "inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";
const chipIdle =
  "border-brand-200 bg-brand-50 text-brand-800 hover:bg-brand-100 dark:border-brand-700 dark:bg-brand-900 dark:text-brand-100 dark:hover:bg-brand-800";
const chipActive = "border-brand-700 bg-brand-700 text-white";
const chipDisabled = "border-zinc-200 text-zinc-400 dark:border-zinc-800 dark:text-zinc-600";

/**
 * Fiscal year selector + month chips ("ทั้งปีงบ" or one month) of a
 * department dashboard. `actions` = extra buttons (Excel, data entry).
 */
export function DeptPeriodBar({
  basePath,
  period,
  minYear,
  maxYear,
  today,
  actions,
}: {
  basePath: string;
  period: DeptPeriod;
  minYear: number;
  maxYear: number;
  today: string;
  actions?: ReactNode;
}) {
  const months = fiscalYearRange(period.fiscalYear).months;
  const thisMonth = today.slice(0, 7);
  return (
    <div className="space-y-3 rounded-xl border border-zinc-200 bg-surface p-3 shadow-sm dark:border-zinc-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <CalendarDays aria-hidden="true" className="h-4 w-4 text-brand-700 dark:text-brand-300" />
            {period.month ? `เดือน ${formatThaiMonthShort(period.month)}` : `ปีงบประมาณ ${period.fiscalYear}`}
          </span>
          <span className="text-zinc-700 dark:text-zinc-300">
            {formatThaiDate(period.start)} – {formatThaiDate(period.end)}
            {period.closed ? "" : " (ถึงวันนี้)"}
          </span>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <div className="max-w-full overflow-x-auto">
            <FiscalYearSelect
              fiscalYear={period.fiscalYear}
              minYear={minYear}
              maxYear={maxYear}
              buildHref={(fy) => `${basePath}?fy=${fy}`}
            />
          </div>
          {actions}
        </div>
      </div>
      <nav aria-label="เลือกเดือน" className="flex flex-wrap gap-1.5">
        <Link
          href={deptPeriodHref(basePath, period.fiscalYear, null)}
          aria-current={period.month === null ? "page" : undefined}
          className={`${chipBase} ${period.month === null ? chipActive : chipIdle}`}
        >
          ทั้งปีงบ
        </Link>
        {months.map((m) =>
          m > thisMonth ? (
            <span key={m} className={`${chipBase} ${chipDisabled}`}>
              {formatThaiMonthShort(m)}
            </span>
          ) : (
            <Link
              key={m}
              href={deptPeriodHref(basePath, period.fiscalYear, m)}
              aria-current={period.month === m ? "page" : undefined}
              className={`${chipBase} ${period.month === m ? chipActive : chipIdle}`}
            >
              {formatThaiMonthShort(m)}
            </Link>
          ),
        )}
      </nav>
    </div>
  );
}
