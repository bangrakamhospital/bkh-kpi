"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Info, X } from "lucide-react";
import type { DistrictKpiCode } from "@/lib/kpi/types";
import { mutedClass } from "../overview/table-styles";
import { DistrictBreakdown } from "./DistrictBreakdown";

/**
 * "รายละเอียด" of an extra district indicator (not a PHS-KPI): definition
 * and the tambon / village breakdown (loaded when opened). Same dialog
 * layout as PhsDetailDialog.
 */
export function DistrictExtraDetailButton({
  code,
  label,
  title,
  criteria,
  definition,
  fiscalYear,
  defaultOpen = false,
}: {
  code: DistrictKpiCode;
  /** Row id shown in the title, e.g. "อ.1". */
  label: string;
  title: string;
  criteria: string;
  definition: string | null;
  fiscalYear: number;
  /** Open on the first render (?code= of the old district links). */
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`รายละเอียด ${label}`}
        className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800 hover:bg-brand-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:bg-brand-900/40 dark:text-brand-200"
      >
        <Info aria-hidden="true" className="h-3.5 w-3.5" />
        รายละเอียด
      </button>
      {open && (
        <dialog
          ref={ref}
          // Nested dialogs (person list) bubble "close": only our own closes.
          onClose={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
          aria-labelledby={titleId}
          className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-surface p-0 text-left text-foreground backdrop:bg-black/50 backdrop:backdrop-blur-sm open:flex sm:m-auto sm:h-auto sm:max-h-[90vh] sm:w-full sm:max-w-5xl sm:rounded-xl"
        >
          <div className="flex min-h-0 w-full flex-col">
            <div className="flex items-start justify-between gap-3 border-b border-zinc-200 p-4 dark:border-zinc-800">
              <div className="min-w-0">
                <h2 id={titleId} className="text-base font-semibold">
                  {label} {title}
                </h2>
                <p className={`mt-0.5 text-xs ${mutedClass}`}>
                  ตัวชี้วัดเพิ่มเติมของอำเภอ (ไม่อยู่ใน PHS-KPI) · ผลจาก HDC ทั้งอำเภอ
                </p>
              </div>
              <button
                type="button"
                onClick={() => ref.current?.close()}
                aria-label="ปิด"
                className="rounded-lg p-1.5 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:hover:bg-zinc-800"
              >
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-xs">
              <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
                <div>
                  <dt className="font-semibold">เกณฑ์</dt>
                  <dd>{criteria}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="font-semibold">นิยามผล HDC</dt>
                  <dd className="whitespace-pre-line">{definition?.split(" | ").join("\n") ?? "-"}</dd>
                </div>
              </dl>
              <DistrictBreakdown code={code} fiscalYear={fiscalYear} />
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
