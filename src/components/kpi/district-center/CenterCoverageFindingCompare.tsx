"use client";

import type { CenterIndicatorDef } from "@/lib/kpi/district-center-types";
import {
  ExcelDownloadButton,
  type ExcelExport,
} from "../overview/ExcelDownloadButton";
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

export interface FindingCompareRow {
  key: string;
  label: string;
  /** null = no row from the server. */
  target: number | null;
  done: number | null;
  /** done was suppressed by the server. */
  hidden: boolean;
  percent: number | null;
}

const selectClass =
  "w-full max-w-md rounded-lg border border-zinc-300 bg-surface px-2 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:border-zinc-700";

/** Tambon comparison of one finding; rows stay in area-code order (no ranking). */
export function CenterCoverageFindingCompare({
  indicators,
  selected,
  onSelect,
  rows,
  suppressedText,
  excel,
}: {
  indicators: CenterIndicatorDef[];
  selected: CenterIndicatorDef;
  onSelect: (code: string) => void;
  rows: FindingCompareRow[];
  suppressedText: string;
  excel: ExcelExport | null;
}) {
  const title = "เปรียบเทียบรายตำบล: ผลที่พบจากการคัดกรอง";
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
          ผลที่พบที่ใช้เปรียบเทียบ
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
        เรียงตามรหัสตำบล ไม่เรียงตามขนาด เพื่อไม่ให้ลำดับเผยค่าที่ปกปิด ร้อยละที่พบสูงไม่ได้หมายความว่าดีหรือไม่ดี
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className={`${tableClass} min-w-[36rem]`}>
          <caption className="sr-only">
            {title}: {selected.name}
          </caption>
          <thead className={theadClass}>
            <tr>
              <th scope="col" className={thClass}>ตำบล</th>
              <th scope="col" className={thRightClass}>ผู้มีผลประเมิน</th>
              <th scope="col" className={thRightClass}>พบ</th>
              <th scope="col" className={thRightClass}>ร้อยละที่พบ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={trClass}>
                <th scope="row" className={`${tdClass} text-left font-medium`}>
                  {r.label}
                </th>
                <td className={tdRightClass}>
                  {r.target === null ? "—" : formatNumber(r.target)}
                </td>
                <td className={tdRightClass}>
                  {r.hidden
                    ? suppressedText
                    : r.done === null
                      ? "—"
                      : formatNumber(r.done)}
                </td>
                <td className={tdRightClass}>
                  {r.percent === null ? "—" : `${formatPercent(r.percent)}%`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
