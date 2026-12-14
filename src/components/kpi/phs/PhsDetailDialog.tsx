"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { formulaLabel, STATUS_LABELS } from "@/lib/kpi/phs/rate";
import { EXCELLENCE_LABELS } from "@/lib/kpi/phs/registry";
import type { PhsRow, PhsView } from "@/lib/kpi/phs/types";
import { formatThaiDate, formatThaiMonthShort } from "../format";
import { chipClass, mutedClass, tdClass, tdRightClass, thClass, thRightClass, trClass } from "../overview/table-styles";
import {
  COMPARABILITY_CHIP,
  COMPARABILITY_LABELS,
  formatCount,
  formatRate,
  PHS_VIEW_TEXT,
  POPULATION_TITLES,
  STATUS_CHIP,
  SUPPRESSED_COUNTS,
} from "./phs-format";

import { VillageDetailButton } from "../VillageDetailButton";
import type { VillageLink } from "./screening-links";

const cell =(v: number | null | undefined) => formatCount(v);

/**
 * Popup of one KPI: definitions, own (hospital / district HDC) vs
 * provincial figures and the monthly table (hospital = month of the event,
 * province = month the district reported). Aggregates only.
 */
export function PhsDetailDialog({
  view = "hospital",
  row,
  months,
  dataAsOf,
  village,
  extra,
  onClose,
}: {
  view?: PhsView;
  row: PhsRow;
  months: string[];
  dataAsOf: string;
  /** Village breakdown of the matching screening indicator (loaded on open). */
  village: VillageLink | null;
  /** Extra section under the definitions (e.g. the district breakdown). */
  extra?: ReactNode;
  onClose: () => void;
}) {
  const t = PHS_VIEW_TEXT[view];
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const h = row.hospital && !row.hospital.error ? row.hospital : null;
  // Small cell (/district, not logged in): rate only, A / B are placeholders.
  const hidden = h?.suppressed === true;
  const p = row.province;
  const asOfMonth = dataAsOf.slice(0, 7);
  const hospitalByMonth = new Map(h?.monthly.map((m) => [m.month, m]) ?? []);
  const hasSuppressed = h?.monthly.some((m) => m.a === null) ?? false;
  const showB = h?.bMode === "cumulative" && h.monthly.some((m) => m.b !== undefined);

  return (
    <dialog
      ref={ref}
      // React propagates the nested village dialog's "close" up the tree:
      // only this dialog's own close unmounts the popup.
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-labelledby="phs-detail-title"
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-surface p-0 text-left text-foreground backdrop:bg-black/50 backdrop:backdrop-blur-sm open:flex sm:m-auto sm:h-auto sm:max-h-[90vh] sm:w-full sm:max-w-5xl sm:rounded-xl"
    >
      <div className="flex min-h-0 w-full flex-col">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200 p-4 dark:border-zinc-800">
          <div className="min-w-0">
            <h2 id="phs-detail-title" className="text-base font-semibold">
              {row.id} {row.name}
            </h2>
            <p className={`mt-0.5 text-xs ${mutedClass}`}>
              {EXCELLENCE_LABELS[row.excellence] ?? row.excellence} · {row.department}
              {row.types.length > 0 ? ` · ${row.types.join(", ")}` : ""}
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
              <dt className="font-semibold">เกณฑ์ (จังหวัด)</dt>
              <dd>
                {row.criteria || "-"} · สูตร {formulaLabel(row.formula)}
              </dd>
            </div>
            <div>
              <dt className="font-semibold">สถานะ</dt>
              {view === "district" ? (
                <dd className="flex flex-wrap items-center gap-1.5">
                  <span className={`${chipClass} ${STATUS_CHIP[row.mainStatus]}`}>
                    {STATUS_LABELS[row.mainStatus]}
                  </span>
                  {row.hospitalStatus ? "ตามผล HDC ทั้งอำเภอ" : "ยังไม่มีผล HDC"}
                </dd>
              ) : (
              <dd className="flex flex-wrap items-center gap-1.5">
                <span className={`${chipClass} ${STATUS_CHIP[row.provinceStatus]}`}>
                  {STATUS_LABELS[row.provinceStatus]}
                </span>
                {row.provinceStatus === "pending" ? "จังหวัด (ยังไม่รายงาน)" : "ตามจังหวัด"}
                {row.hospitalStatus && (
                  <>
                    · {t.own}
                    <span className={`${chipClass} ${STATUS_CHIP[row.hospitalStatus]}`}>
                      {STATUS_LABELS[row.hospitalStatus]}
                    </span>
                  </>
                )}
              </dd>
              )}
            </div>
            <div>
              <dt className="font-semibold">{t.ownDetail(formatThaiDate(dataAsOf))}</dt>
              <dd>
                {row.hospital === null
                  ? t.ownMissing
                  : row.hospital.error
                    ? row.hospital.error
                    : hidden
                      ? `${formatRate(row.hospital.rate, row.formula)} (${SUPPRESSED_COUNTS} เข้าสู่ระบบเพื่อดู)`
                      : `${formatRate(row.hospital.rate, row.formula)} (A ${formatCount(row.hospital.a)} / B ${formatCount(row.hospital.b)})`}
                {row.comparability !== "none" && (
                  <span className={`${chipClass} ${COMPARABILITY_CHIP[row.comparability]} ml-1.5`}>
                    {COMPARABILITY_LABELS[row.comparability]}
                  </span>
                )}
              </dd>
              {row.population && <dd className={mutedClass}>{POPULATION_TITLES[row.population]}</dd>}
              {row.caveat && <dd className={mutedClass}>หมายเหตุ: {row.caveat}</dd>}
            </div>
            <div>
              <dt className="font-semibold">{t.provinceDetail}</dt>
              <dd>
                {p
                  ? `${formatRate(p.rate, row.formula)} (A ${formatCount(p.a)} / B ${formatCount(p.b)})`
                  : "ไม่มีข้อมูลจังหวัด"}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="font-semibold">
                {t.definitionTitle} ({t.groupLabels[row.group]})
              </dt>
              <dd className="whitespace-pre-line">{row.definition?.split(" | ").join("\n") ?? "-"}</dd>
            </div>
          </dl>

          {extra}

          {village && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-brand-200 bg-brand-50/60 p-3 dark:border-brand-800 dark:bg-brand-900/20">
              <VillageDetailButton {...village} />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold">รายหมู่บ้าน: {village.title}</h3>
                <p className={mutedClass}>
                  ผล รพ. แยกตามหมู่บ้าน (ตัวชี้วัดคัดกรองเดิม ข้อ {village.no}, {village.periodLabel}) โหลดเมื่อกดเปิด
                </p>
              </div>
            </div>
          )}

          <div>
            <h3 className="text-sm font-semibold">รายเดือน ต.ค.–ก.ย.</h3>
            <p className={mutedClass}>
              {t.monthlyOwnNote(showB)} · จังหวัด = ค่าที่อำเภอรายงานในเดือนนั้น
              (หลายตัวรายงานรวมไว้เดือนเดียวหรือรายไตรมาส)
              {hasSuppressed ? " · \"<5\" = ปกปิดจำนวน 1–4 ราย" : ""}
            </p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[52rem] text-xs">
                <thead className="bg-brand-700 text-white dark:bg-brand-800">
                  <tr>
                    <th scope="col" className={thClass}>แหล่ง</th>
                    <th scope="col" className={thRightClass}>B (เป้า)</th>
                    {months.map((m) => (
                      <th key={m} scope="col" className={thRightClass}>
                        {formatThaiMonthShort(m)}
                      </th>
                    ))}
                    <th scope="col" className={thRightClass}>รวม A</th>
                    <th scope="col" className={thRightClass}>อัตรา</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className={trClass}>
                    <th scope="row" className={`${tdClass} text-left font-semibold`}>{t.ownTag} (A)</th>
                    <td className={tdRightClass}>{h && !hidden ? cell(h.b) : "-"}</td>
                    {months.map((m) => {
                      const v = hospitalByMonth.get(m);
                      return (
                        <td key={m} className={tdRightClass}>
                          {!h || m > asOfMonth || !v ? "-" : v.a === null ? "<5" : cell(v.a)}
                        </td>
                      );
                    })}
                    <td className={`${tdRightClass} font-semibold`}>{h && !hidden ? cell(h.a) : "-"}</td>
                    <td className={`${tdRightClass} font-semibold`}>{h ? formatRate(h.rate, row.formula) : "-"}</td>
                  </tr>
                  {showB && h && (
                    <tr className={trClass}>
                      <th scope="row" className={`${tdClass} text-left font-semibold`}>{t.ownTag} (B)</th>
                      <td className={tdRightClass}>{cell(h.b)}</td>
                      {months.map((m) => {
                        const v = hospitalByMonth.get(m);
                        return (
                          <td key={m} className={tdRightClass}>
                            {m > asOfMonth || !v ? "-" : cell(v.b ?? 0)}
                          </td>
                        );
                      })}
                      <td className={tdRightClass} />
                      <td className={tdRightClass} />
                    </tr>
                  )}
                  <tr className={trClass}>
                    <th scope="row" className={`${tdClass} text-left font-semibold`}>จังหวัด (A)</th>
                    <td className={tdRightClass}>{p ? cell(p.b) : "-"}</td>
                    {months.map((m, i) => (
                      <td key={m} className={tdRightClass}>
                        {p ? cell(p.months[i]) : "-"}
                      </td>
                    ))}
                    <td className={`${tdRightClass} font-semibold`}>{p ? cell(p.a) : "-"}</td>
                    <td className={`${tdRightClass} font-semibold`}>{p ? formatRate(p.rate, row.formula) : "-"}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
