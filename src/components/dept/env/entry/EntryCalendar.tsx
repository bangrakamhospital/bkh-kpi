"use client";

import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, RotateCw } from "lucide-react";
import { btnOutline } from "@/components/erp/ui";
import { isoWeekday } from "@/lib/dept/env-calc";
import { monthLabel } from "../../period";

/** Shared month navigation + day calendar of the Env entry pages (water / waste). */

/** Earliest month the entry pages navigate back to. */
export const ENTRY_MIN_MONTH = "2015-01";

export function shiftMonth(month: string, by: number): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

export function daysOf(month: string): string[] {
  const n = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

const WEEKDAYS = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];

export function MonthNav({
  month,
  thisMonth,
  onShift,
  onReload,
}: {
  month: string;
  thisMonth: string;
  onShift: (by: number) => void;
  onReload: () => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={`${btnOutline} py-2`} onClick={() => onShift(-1)} aria-label="เดือนก่อนหน้า">
        <ChevronLeft aria-hidden="true" className="h-4 w-4" />
      </button>
      <span className="min-w-24 text-center text-sm font-semibold">{monthLabel(month)}</span>
      <button
        type="button"
        className={`${btnOutline} py-2`}
        onClick={() => onShift(1)}
        disabled={month >= thisMonth}
        aria-label="เดือนถัดไป"
      >
        <ChevronRight aria-hidden="true" className="h-4 w-4" />
      </button>
      <button type="button" className={`${btnOutline} py-2`} onClick={onReload} aria-label="โหลดใหม่">
        <RotateCw aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}

/** One day cell: screen-reader label + the dots shown under the day number. */
export interface CalendarDay {
  label: string;
  dots: ReactNode;
}

export function MonthCalendar({
  month,
  day,
  today,
  describe,
  onPick,
}: {
  month: string;
  day: string;
  today: string;
  describe: (day: string) => CalendarDay;
  onPick: (day: string) => void;
}) {
  const days = daysOf(month);
  const lead = isoWeekday(days[0]) - 1;
  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-zinc-600 dark:text-zinc-400">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead-${i}`} />
        ))}
        {days.map((d) => {
          const selected = d === day;
          const { label, dots } = describe(d);
          return (
            <button
              key={d}
              type="button"
              disabled={d > today}
              aria-pressed={selected}
              aria-label={label}
              onClick={() => onPick(d)}
              className={`flex min-h-11 flex-col items-center justify-center rounded-md border text-xs tabular-nums focus-visible:outline-2 focus-visible:outline-brand-600 disabled:opacity-40 ${
                selected
                  ? "border-brand-700 bg-brand-50 font-semibold dark:bg-brand-900/40"
                  : d === today
                    ? "border-brand-400"
                    : "border-zinc-200 dark:border-zinc-800"
              }`}
            >
              {Number(d.slice(8, 10))}
              <span aria-hidden="true" className="mt-0.5 flex gap-0.5">
                {dots}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
