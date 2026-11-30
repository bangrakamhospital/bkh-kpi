"use client";

import type { CenterIndicatorDef } from "@/lib/kpi/district-center-types";
import {
  ExcelDownloadButton,
  type ExcelExport,
} from "../overview/ExcelDownloadButton";
import { ProgressBar } from "../ProgressBar";
import { formatNumber, formatPercent } from "../format";
import {
  tableClass,
  tdClass,
  tdRightClass,
  theadClass,
  thClass,
  thRightClass,
  trClass,
} from "../overview/table-styles";

export interface CompareRow {
  key: string;
  label: string;
  filter: "unit" | "tambon" | "moo";
  target: number;
  done: number;
  /** null = zero target. */
  percent: number | null;
}

const selectClass =
  "w-full max-w-md rounded-lg border border-zinc-300 bg-surface px-2 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:border-zinc-700";

/** Comparison of one coverage indicator across areas (lowest percent first). */
export function CenterCoverageCompare({
  title,
  levelLabel,
  indicators,
  selected,
  onSelect,
  rows,
  onPick,
  excel,
}: {
  title: string;
  levelLabel: string;
  indicators: CenterIndicatorDef[];
  selected: CenterIndicatorDef;
  onSelect: (code: string) => void;
  rows: CompareRow[];
  onPick: (row: CompareRow) => void;
  excel: ExcelExport | null;
}) {
  return (
    <section
      aria-label={title}
      className="min-w-0 rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm dark:border-zinc-800"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {excel && <ExcelDownloadButton data={excel} />}
      </div>
      <label className="mt-3 block space-y-1">
        <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
          ตัวชี้วัดที่ใช้เปรียบเทียบ
        </span>
        <select
          className={selectClass}
          value={selected.code}
          onChange={(e) => onSelect(e.target.value)}
        >
          {indicators.map((i) => (
            <option key={i.code} value={i.code}>
              {i.group} · {i.name}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
        เรียงตามร้อยละจากน้อยไปมาก (พื้นที่ที่ควรติดตามก่อน) พื้นที่ที่ไม่มีเป้าหมายอยู่ท้ายสุด
        คลิกที่ชื่อเพื่อกรองลงไปในระดับนั้น
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className={`${tableClass} min-w-[40rem]`}>
          <caption className="sr-only">
            {title}: {selected.name}
          </caption>
          <thead className={theadClass}>
            <tr>
              <th scope="col" className={thClass}>{levelLabel}</th>
              <th scope="col" className={thRightClass}>เป้าหมาย</th>
              <th scope="col" className={thRightClass}>ทำแล้ว</th>
              <th scope="col" className={thRightClass}>คงเหลือ</th>
              <th scope="col" className={thClass}>ร้อยละ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.key}
                onClick={() => onPick(r)}
                className={`${trClass} cursor-pointer hover:bg-brand-50 dark:hover:bg-brand-900/40`}
              >
                <td className={tdClass}>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPick(r);
                    }}
                    className="text-left font-medium text-brand-800 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:text-brand-200"
                  >
                    {r.label}
                  </button>
                </td>
                <td className={tdRightClass}>{formatNumber(r.target)}</td>
                <td className={tdRightClass}>{formatNumber(r.done)}</td>
                <td className={tdRightClass}>
                  {formatNumber(Math.max(0, r.target - r.done))}
                </td>
                <td className={tdClass}>
                  {r.percent === null ? (
                    "—"
                  ) : (
                    <div className="space-y-1">
                      <span className="font-semibold tabular-nums">
                        {formatPercent(r.percent)}%
                      </span>
                      <ProgressBar
                        percent={r.percent}
                        targetPercent={selected.targetPercent}
                        barClass="bg-brand-600"
                        label={`ความครอบคลุม ${r.label}`}
                      />
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
