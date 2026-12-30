"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Lock, RotateCw } from "lucide-react";
import { useErpGet } from "@/components/erp/erp-client";
import { btnOutline, cardCls, ErrorCard, LoadingCard } from "@/components/erp/ui";
import { formatThaiDate } from "@/components/kpi/format";
import { isoWeekday } from "@/lib/dept/env-calc";
import {
  ENV_ENTRY_PATH,
  ENV_FORM_LABELS,
  ENV_PATH,
  ENV_SECTIONS,
  WATER_FORMS,
  type EnvMonthResponse,
  type EnvRecordWithNames,
  type WaterForm,
} from "@/lib/dept/env-types";
import { monthLabel } from "../../period";
import { MeterForm, PumpForm, QualityForm, WastewaterForm } from "./EnvForms";
import { ParamRangeEditor } from "./ParamRangeEditor";
import type { RecordChange } from "./useEnvRecord";

const SECTION = "water" as const;

const shiftMonth = (month: string, by: number) => {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
};
const daysOf = (month: string) => {
  const n = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
};

const FORM_DOT: Record<WaterForm, string> = {
  quality: "bg-sky-500",
  wastewater: "bg-teal-500",
  meter: "bg-violet-500",
  pump: "bg-amber-500",
};
const WEEKDAYS = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];

/**
 * Data entry of the "water" section: month calendar (dots = forms already
 * recorded), then one form per tab for the selected day. Loaded from
 * GET /api/dept/env/records (any approved login may read); editing needs
 * the section's ERP role, enforced by the API on every call.
 */
export function EnvWaterEntry({ initialMonth, initialDay, today }: { initialMonth: string; initialDay: string; today: string }) {
  const [month, setMonth] = useState(initialMonth);
  const [day, setDay] = useState(initialDay);
  const [tab, setTab] = useState<WaterForm>("quality");
  const [generation, setGeneration] = useState(0);
  const { data, loading, error, reload, setData } = useErpGet<EnvMonthResponse>(
    `/api/dept/env/records?section=${SECTION}&month=${month}`,
  );
  const section = ENV_SECTIONS[SECTION];
  const thisMonth = today.slice(0, 7);

  function go(nextMonth: string, nextDay: string) {
    setMonth(nextMonth);
    setDay(nextDay);
    window.history.replaceState(null, "", `${ENV_ENTRY_PATH}?m=${nextMonth}&d=${nextDay}`);
  }
  function changeMonth(by: number) {
    const m = shiftMonth(month, by);
    if (m > thisMonth || m < "2015-01") return;
    go(m, m === thisMonth ? today : `${m}-01`);
  }
  function onChange(c: RecordChange) {
    if (!data) return;
    const records =
      c.type === "saved"
        ? [...data.records.filter((r) => r.id !== c.record.id), c.record]
        : data.records.filter((r) => r.id !== c.id);
    setData({ ...data, records });
  }
  function fullReload() {
    setGeneration((g) => g + 1);
    reload();
  }

  const header = (
    <div className={`${cardCls} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">บันทึกข้อมูล{section.label}</h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">ผู้กรอก: {section.editorGroup} · ผู้บันทึก = บัญชีที่เข้าสู่ระบบ</p>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className={`${btnOutline} py-2`} onClick={() => changeMonth(-1)} aria-label="เดือนก่อนหน้า">
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          </button>
          <span className="min-w-24 text-center text-sm font-semibold">{monthLabel(month)}</span>
          <button
            type="button"
            className={`${btnOutline} py-2`}
            onClick={() => changeMonth(1)}
            disabled={month >= thisMonth}
            aria-label="เดือนถัดไป"
          >
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </button>
          <button type="button" className={`${btnOutline} py-2`} onClick={fullReload} aria-label="โหลดใหม่">
            <RotateCw aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      </div>
      <Calendar month={month} day={day} today={today} records={data?.records ?? []} onPick={(d) => go(month, d)} />
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
        {WATER_FORMS.map((f) => (
          <li key={f} className="inline-flex items-center gap-1">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${FORM_DOT[f]}`} />
            {ENV_FORM_LABELS[f]}
          </li>
        ))}
      </ul>
    </div>
  );

  if (loading) return <div className="space-y-4">{header}<LoadingCard label="กำลังโหลดข้อมูลของเดือน..." /></div>;
  if (error || !data) return <div className="space-y-4">{header}{error && <ErrorCard error={error} onRetry={reload} />}</div>;

  const record = data.records.find((r) => r.day === day && r.form === tab);
  const common = { section: SECTION, day, record, access: data.access, onChange };
  const key = `${day}-${tab}-${generation}`;

  return (
    <div className="space-y-4">
      {header}
      {!data.access.edit && (
        <div className={`${cardCls} flex items-start gap-2 text-xs text-zinc-600 dark:text-zinc-400`}>
          <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <span className="block font-medium text-zinc-800 dark:text-zinc-200">ดูได้อย่างเดียว: คุณยังไม่มีสิทธิ์บันทึกข้อมูลกลุ่มนี้</span>
            ผู้มีสิทธิ์บันทึก: {section.editorGroup} ที่ได้รับบทบาท ERP “ผู้บันทึกของหน่วยงาน” หรือ “หัวหน้าหน่วยงาน” ของหน่วยงานรหัส{" "}
            {section.orgUnitCode} ขอสิทธิ์ได้จากผู้ดูแล ERP
          </span>
        </div>
      )}
      <section aria-label="แบบฟอร์มของวันที่เลือก" className={`${cardCls} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{formatThaiDate(day)}</h2>
          <Link href={`${ENV_PATH}?m=${month}`} className="text-xs text-brand-800 underline dark:text-brand-200">
            ดู Dashboard เดือนนี้
          </Link>
        </div>
        <div role="tablist" aria-label="แบบฟอร์ม" className="grid grid-cols-2 gap-1 sm:grid-cols-4">
          {WATER_FORMS.map((f) => {
            const done = data.records.some((r) => r.day === day && r.form === f);
            return (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={tab === f}
                onClick={() => setTab(f)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-2 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-brand-600 ${
                  tab === f
                    ? "border-brand-700 bg-brand-700 text-white"
                    : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                }`}
              >
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${done ? FORM_DOT[f] : "bg-zinc-300 dark:bg-zinc-600"}`} />
                {ENV_FORM_LABELS[f]}
                <span className="sr-only">{done ? "(บันทึกแล้ว)" : "(ยังไม่บันทึก)"}</span>
              </button>
            );
          })}
        </div>
        <div role="tabpanel">
          {tab === "quality" && <QualityForm key={key} {...common} params={data.params} />}
          {tab === "wastewater" && <WastewaterForm key={key} {...common} />}
          {tab === "meter" && (
            <MeterForm key={key} {...common} monthRecords={data.records} priorMeters={data.priorMeters} />
          )}
          {tab === "pump" && <PumpForm key={key} {...common} />}
        </div>
      </section>
      {data.access.admin && (
        <ParamRangeEditor
          params={data.params}
          onSaved={(p) => setData({ ...data, params: data.params.map((x) => (x.code === p.code ? p : x)) })}
        />
      )}
    </div>
  );
}

function Calendar({
  month,
  day,
  today,
  records,
  onPick,
}: {
  month: string;
  day: string;
  today: string;
  records: EnvRecordWithNames[];
  onPick: (day: string) => void;
}) {
  const days = daysOf(month);
  const lead = isoWeekday(days[0]) - 1;
  const formsOn = (d: string) => new Set(records.filter((r) => r.day === d).map((r) => r.form));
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
          const future = d > today;
          const selected = d === day;
          const done = formsOn(d);
          return (
            <button
              key={d}
              type="button"
              disabled={future}
              aria-pressed={selected}
              aria-label={`${formatThaiDate(d)} บันทึกแล้ว ${done.size} จาก ${WATER_FORMS.length} แบบฟอร์ม`}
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
                {WATER_FORMS.map((f) => (
                  <span key={f} className={`h-1.5 w-1.5 rounded-full ${done.has(f) ? FORM_DOT[f] : "bg-zinc-200 dark:bg-zinc-700"}`} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
