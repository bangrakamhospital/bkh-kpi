"use client";

import { useState } from "react";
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

/** One P&P Basic item, summed over the current filter (from DistrictPpView). */
export interface WorkloadItem {
  code: string;
  name: string;
  group: string;
  /** Count unit, e.g. "คน", "เข็ม". Never added across items. */
  unitLabel: string;
  error?: string;
  target: number;
  done: number;
  /** null when the target is 0. */
  percent: number | null;
}

export interface WorkloadUnitRow {
  hospcode: string;
  label: string;
  target: number;
  done: number;
  percent: number | null;
}

const selectClass =
  "w-full min-w-40 rounded-lg border border-zinc-300 bg-surface px-2 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:border-zinc-700";
const NONE = "—";
const unitTextClass = "block text-xs text-zinc-600 dark:text-zinc-400";

const remaining = (target: number, done: number): number =>
  Math.max(0, target - done);

/**
 * PP workload (checklist item 5): work VOLUME of P&P Basic Services per
 * item in its own unit, plus a per-unit comparison for one selected item.
 * All numbers are passed in from DistrictPpView's itemRows, so they equal
 * the money table below by construction.
 */
export function PpWorkloadSummary({
  items,
  unitRowsByCode,
  excelSubtitle,
  fileTag,
  notes,
}: {
  items: WorkloadItem[];
  unitRowsByCode: Record<string, WorkloadUnitRow[]>;
  excelSubtitle: string;
  fileTag: string;
  notes: string[];
}) {
  const usable = items.filter((i) => !i.error);
  const [picked, setPicked] = useState("");
  const selected =
    usable.find((i) => i.code === picked) ??
    usable.find((i) => i.target > 0) ??
    usable[0];
  const unitRows = selected ? (unitRowsByCode[selected.code] ?? []) : [];

  const itemsExcel: ExcelExport = {
    fileName: `district-pp-workload-${fileTag}`,
    title: "ปริมาณงาน P&P Basic Services ทั้งอำเภอบางระกำ",
    subtitle: excelSubtitle,
    sheetName: "ปริมาณงาน",
    columns: [
      { header: "รายการ" },
      { header: "กลุ่ม" },
      { header: "หน่วยนับ" },
      { header: "เป้าหมาย", format: "int" },
      { header: "ทำแล้ว", format: "int" },
      { header: "คงเหลือ", format: "int" },
      { header: "ร้อยละ", format: "pct" },
    ],
    rows: items.map((i) => [
      i.name,
      i.group,
      i.unitLabel,
      i.error ? null : i.target,
      i.error ? null : i.done,
      i.error ? null : remaining(i.target, i.done),
      i.error ? null : i.percent,
    ]),
    notes: [
      "แต่ละรายการนับในหน่วยของตัวเอง ไม่รวมข้ามรายการ (คน, เข็ม, ครั้ง ฯลฯ)",
      ...notes,
    ],
  };
  const unitExcel: ExcelExport | null =
    selected && unitRows.length > 0
      ? {
          fileName: `district-pp-workload-${selected.code}-${fileTag}`,
          title: `${selected.name} รายหน่วยบริการ`,
          subtitle: excelSubtitle,
          sheetName: "รายหน่วยบริการ",
          columns: [
            { header: "หน่วยบริการ" },
            { header: `เป้าหมาย (${selected.unitLabel})`, format: "int" },
            { header: `ทำแล้ว (${selected.unitLabel})`, format: "int" },
            { header: `คงเหลือ (${selected.unitLabel})`, format: "int" },
            { header: "ร้อยละ", format: "pct" },
          ],
          rows: unitRows.map((r) => [
            r.label,
            r.target,
            r.done,
            remaining(r.target, r.done),
            r.percent,
          ]),
          notes,
        }
      : null;

  return (
    <div className="space-y-4">
      <section
        aria-label="ปริมาณงานรายรายการ"
        className="min-w-0 rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm dark:border-zinc-800"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="text-base font-semibold">
            ปริมาณงาน P&amp;P Basic Services รายรายการ
          </h2>
          {items.length > 0 && <ExcelDownloadButton data={itemsExcel} />}
        </div>
        <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
          แต่ละรายการนับในหน่วยของตัวเอง ไม่นำมารวมข้ามรายการ ตารางเงินอยู่ด้านล่าง
        </p>
        {items.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">
            ไม่พบรายการ
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className={`${tableClass} min-w-[44rem]`}>
              <caption className="sr-only">
                ปริมาณงาน P&amp;P Basic Services เป้าหมาย ทำแล้ว คงเหลือ และร้อยละ รายรายการ
              </caption>
              <thead className={theadClass}>
                <tr>
                  <th scope="col" className={thClass}>รายการ</th>
                  <th scope="col" className={thRightClass}>เป้าหมาย</th>
                  <th scope="col" className={thRightClass}>ทำแล้ว</th>
                  <th scope="col" className={thRightClass}>คงเหลือ</th>
                  <th scope="col" className={thRightClass}>ร้อยละ</th>
                  <th scope="col" className={thClass}>ความคืบหน้า</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.code} className={trClass}>
                    <th scope="row" className={`${tdClass} text-left font-medium`}>
                      {i.name}
                      <span className="block text-xs font-normal text-zinc-600 dark:text-zinc-400">
                        {i.group}
                      </span>
                      {i.error && (
                        <span
                          role="alert"
                          className="block text-xs font-semibold text-red-700 dark:text-red-300"
                        >
                          {i.error}
                        </span>
                      )}
                    </th>
                    {i.error ? (
                      <>
                        <td className={tdRightClass}>{NONE}</td>
                        <td className={tdRightClass}>{NONE}</td>
                        <td className={tdRightClass}>{NONE}</td>
                        <td className={tdRightClass}>{NONE}</td>
                      </>
                    ) : (
                      <>
                        <td className={tdRightClass}>
                          {formatNumber(i.target)}
                          <span className={unitTextClass}>{i.unitLabel}</span>
                        </td>
                        <td className={tdRightClass}>
                          {formatNumber(i.done)}
                          <span className={unitTextClass}>{i.unitLabel}</span>
                        </td>
                        <td className={tdRightClass}>
                          {formatNumber(remaining(i.target, i.done))}
                          <span className={unitTextClass}>{i.unitLabel}</span>
                        </td>
                        <td className={tdRightClass}>
                          {i.percent === null ? NONE : formatPercent(i.percent)}
                        </td>
                      </>
                    )}
                    <td className={tdClass}>
                      {i.error || i.percent === null ? (
                        NONE
                      ) : (
                        <ProgressBar
                          percent={i.percent}
                          targetPercent={100}
                          barClass="bg-brand-600"
                          label={`ความคืบหน้า ${i.name}`}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selected && (
        <section
          aria-label="เปรียบเทียบรายหน่วยบริการ"
          className="min-w-0 rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm dark:border-zinc-800"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="text-base font-semibold">
              เปรียบเทียบปริมาณงานรายหน่วยบริการ
            </h2>
            {unitExcel && <ExcelDownloadButton data={unitExcel} />}
          </div>
          <label className="mt-2 block max-w-lg space-y-1">
            <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              เลือกรายการ
            </span>
            <select
              className={selectClass}
              value={selected.code}
              onChange={(e) => setPicked(e.target.value)}
            >
              {usable.map((i) => (
                <option key={i.code} value={i.code}>
                  {i.name} ({i.unitLabel})
                </option>
              ))}
            </select>
          </label>
          {unitRows.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-700 dark:text-zinc-300">
              ไม่พบข้อมูลหน่วยบริการ
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className={`${tableClass} min-w-[36rem]`}>
                <caption className="sr-only">
                  {selected.name} รายหน่วยบริการ หน่วยนับ {selected.unitLabel}
                </caption>
                <thead className={theadClass}>
                  <tr>
                    <th scope="col" className={thClass}>หน่วยบริการ</th>
                    <th scope="col" className={thRightClass}>เป้าหมาย ({selected.unitLabel})</th>
                    <th scope="col" className={thRightClass}>ทำแล้ว ({selected.unitLabel})</th>
                    <th scope="col" className={thRightClass}>คงเหลือ ({selected.unitLabel})</th>
                    <th scope="col" className={thRightClass}>ร้อยละ</th>
                  </tr>
                </thead>
                <tbody>
                  {unitRows.map((r) => (
                    <tr key={r.hospcode} className={trClass}>
                      <th scope="row" className={`${tdClass} text-left font-medium`}>
                        {r.label}
                      </th>
                      <td className={tdRightClass}>{formatNumber(r.target)}</td>
                      <td className={tdRightClass}>{formatNumber(r.done)}</td>
                      <td className={tdRightClass}>
                        {formatNumber(remaining(r.target, r.done))}
                      </td>
                      <td className={tdRightClass}>
                        {r.percent === null ? NONE : formatPercent(r.percent)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
            เรียงตามจำนวนคงเหลือมากไปน้อย หน่วยนับ: {selected.unitLabel}
          </p>
        </section>
      )}
    </div>
  );
}
