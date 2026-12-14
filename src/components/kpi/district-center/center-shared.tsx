import Link from "next/link";
import { CalendarDays, Clock, Info } from "lucide-react";
import { HDC_MIN_FISCAL_YEAR } from "@/lib/kpi/district-areas";
import { FiscalYearSelect } from "../FiscalYearSelect";
import { formatThaiDate } from "../format";

export type Param = string | string[] | undefined;

/** ?fy= against [HDC_MIN_FISCAL_YEAR, maxYear]; no param = maxYear. */
export function parseFiscalYear(
  raw: Param,
  maxYear: number,
): { year: number; error?: string } {
  if (raw === undefined) return { year: maxYear };
  if (typeof raw !== "string" || !/^\d{4}$/.test(raw)) {
    return { year: maxYear, error: "รูปแบบปีงบประมาณไม่ถูกต้อง (ตัวอย่าง: ?fy=2569)" };
  }
  const year = Number(raw);
  if (year < HDC_MIN_FISCAL_YEAR || year > maxYear) {
    return {
      year: maxYear,
      error: `ปีงบประมาณต้องอยู่ในช่วง ${HDC_MIN_FISCAL_YEAR} ถึง ${maxYear}`,
    };
  }
  return { year };
}

export function AlertBox({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
    >
      {message}
    </div>
  );
}

/** Fiscal year, data date and the fiscal-year selector. */
export function CenterDataHeader({
  title,
  fiscalYear,
  dataAsOf,
  maxYear,
  buildHref,
}: {
  title: string;
  fiscalYear: number;
  dataAsOf: string | null;
  maxYear: number;
  buildHref: (fy: number) => string;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-surface p-3 shadow-sm dark:border-zinc-800">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <CalendarDays
            aria-hidden="true"
            className="h-4 w-4 text-brand-700 dark:text-brand-300"
          />
          {title} ปีงบประมาณ {fiscalYear}
        </span>
        {dataAsOf && (
          <span className="inline-flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
            <Clock
              aria-hidden="true"
              className="h-4 w-4 text-brand-700 dark:text-brand-300"
            />
            ข้อมูล ณ วันที่ {formatThaiDate(dataAsOf)}
          </span>
        )}
      </div>
      <div className="max-w-full overflow-x-auto">
        <FiscalYearSelect
          fiscalYear={fiscalYear}
          minYear={HDC_MIN_FISCAL_YEAR}
          maxYear={maxYear}
          buildHref={buildHref}
        />
      </div>
    </div>
  );
}

/** HDC has no data for this FY yet (same wording as the /district page notice). */
export function NoDataNotice({ tryHref }: { tryHref: string }) {
  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
    >
      <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <p>
        ฐาน HDC ยังไม่มีข้อมูลผลงานของปีงบนี้ (ข้อมูลล่าช้า) ลองเลือกปีงบ{" "}
        <Link href={tryHref} className="font-semibold underline">
          {HDC_MIN_FISCAL_YEAR}
        </Link>
      </p>
    </div>
  );
}

/** Summary card (title, big value, sub text). */
export function SummaryCard({
  title,
  value,
  sub,
}: {
  title: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm dark:border-zinc-800">
      <p className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
        {title}
      </p>
      <p className="mt-2 break-words text-base font-bold tabular-nums text-zinc-950 dark:text-zinc-50">
        {value}
      </p>
      {sub && (
        <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{sub}</p>
      )}
    </div>
  );
}
