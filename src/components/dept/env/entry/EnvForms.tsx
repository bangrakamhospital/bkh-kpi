"use client";

import { useState, type ReactNode } from "react";
import { CheckCircle2, Plus, Save, ShieldCheck, Trash2, X } from "lucide-react";
import { fmtDateTime, parseNumberInput } from "@/components/erp/erp-client";
import { btnDanger, btnOutline, btnPrimary, btnSuccess, BusyIcon, inputCls, labelCls } from "@/components/erp/ui";
import {
  isOutOfRange,
  isScheduledDay,
  meterUsage,
  normalRangeText,
  pumpRunHours,
  scheduleText,
} from "@/lib/dept/env-calc";
import {
  ENV_LIMITS,
  EQUIPMENT,
  METERS,
  PUMPS,
  QUALITY_SLOTS,
  type EnvAccess,
  type EnvFormData,
  type EnvParam,
  type EnvRecordWithNames,
  type EnvSection,
  type EquipmentKey,
  type EquipmentStatus,
  type MeterData,
  type MeterKey,
  type PriorMeterReadings,
  type PumpKey,
  type Reading,
} from "@/lib/dept/env-types";
import { useEnvRecord, type RecordChange } from "./useEnvRecord";

/**
 * The four paper forms of the "water" section as phone-friendly forms.
 * Numbers are typed as text (inputMode decimal) and parsed here; the
 * server validates everything again (src/lib/dept/env.ts).
 */

export interface FormProps {
  section: EnvSection;
  day: string;
  record: EnvRecordWithNames | undefined;
  access: EnvAccess;
  onChange: (c: RecordChange) => void;
}

const numText = (n: Reading | undefined) => (n === null || n === undefined ? "" : String(n));
/** 16px on phones (iOS Safari zooms into inputs under 16px), 12px from sm up. */
const fieldCls = inputCls.replace("text-xs", "text-base sm:text-xs");
const inputNum = `${fieldCls} py-2 text-right tabular-nums`;
const outCls = "border-red-500 bg-red-50 text-red-800 dark:border-red-500 dark:bg-red-950/40 dark:text-red-200";
const hintCls = "text-xs text-zinc-600 dark:text-zinc-400";
const groupCls = "space-y-2 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800";

/** Parse text inputs: { ok:false, label } on the first invalid one. */
function parseNums<K extends string>(
  values: Record<K, string>,
  labels: Record<K, string>,
): { ok: true; nums: Record<K, Reading> } | { ok: false; label: string } {
  const nums = {} as Record<K, Reading>;
  for (const k of Object.keys(values) as K[]) {
    const t = values[k].trim();
    if (!t) {
      nums[k] = null;
      continue;
    }
    const n = parseNumberInput(t);
    if (n === null || n < 0) return { ok: false, label: labels[k] };
    nums[k] = n;
  }
  return { ok: true, nums };
}

/** Footer: who recorded / verified + save / delete / verify buttons (also used by the waste forms). */
export function FormFooter({
  props,
  state,
  onSave,
}: {
  props: FormProps;
  state: Pick<ReturnType<typeof useEnvRecord>, "busy" | "message" | "remove" | "verify">;
  onSave: () => void;
}) {
  const { record, access } = props;
  return (
    <div className="space-y-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
      {record && (
        <p className={hintCls}>
          ผู้บันทึก {record.createdByName || "-"}
          {record.enteredByName !== record.createdByName && ` · แก้ไขล่าสุด ${record.enteredByName}`} ·{" "}
          {fmtDateTime(record.updatedAt)}
          {record.verifiedByName ? (
            <span className="ml-1 inline-flex items-center gap-1 font-medium text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
              ผู้ควบคุม {record.verifiedByName} ({fmtDateTime(record.verifiedAt)})
            </span>
          ) : (
            " · ยังไม่ได้ยืนยันโดยผู้ควบคุม"
          )}
        </p>
      )}
      {state.message && (
        <p
          role={state.message.ok ? "status" : "alert"}
          className={`text-xs ${state.message.ok ? "text-emerald-800 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}
        >
          {state.message.text}
        </p>
      )}
      {access.edit && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${btnPrimary} px-4 py-2`} disabled={state.busy !== null} onClick={onSave}>
            <BusyIcon busy={state.busy === "save"} icon={Save} />
            {record ? "บันทึกการแก้ไข" : "บันทึก"}
          </button>
          {record && (
            <button type="button" className={`${btnDanger} py-2`} disabled={state.busy !== null} onClick={state.remove}>
              <BusyIcon busy={state.busy === "delete"} icon={Trash2} />
              ลบ
            </button>
          )}
          {record && access.verify && !record.verifiedByName && !record.mine && (
            <button type="button" className={`${btnSuccess} py-2`} disabled={state.busy !== null} onClick={state.verify}>
              <BusyIcon busy={state.busy === "verify"} icon={ShieldCheck} />
              ยืนยัน (ผู้ควบคุม)
            </button>
          )}
        </div>
      )}
      {record && access.edit && record.verifiedByName && (
        <p className={hintCls}>แก้ไขหลังยืนยันแล้ว การยืนยันจะถูกยกเลิก ต้องให้ผู้ควบคุมยืนยันใหม่</p>
      )}
    </div>
  );
}

export function NoteField({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled: boolean }) {
  return (
    <label className={labelCls}>
      <span>หมายเหตุ</span>
      <textarea
        className={`${fieldCls} min-h-16`}
        maxLength={ENV_LIMITS.note}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

// --- quality ----------------------------------------------------------------------

export function QualityForm(props: FormProps & { params: EnvParam[] }) {
  const { record, params, access, day } = props;
  const data = record?.form === "quality" ? record.data : undefined;
  const [values, setValues] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(
      params.map((p) => [p.code, Array.from({ length: p.readingsPerDay }, (_, i) => numText(data?.readings[p.code]?.[i]))]),
    ),
  );
  const [note, setNote] = useState(data?.note ?? "");
  const state = useEnvRecord({ ...props, form: "quality" });
  const disabled = !access.edit;

  function submit() {
    const readings: Record<string, Reading[]> = {};
    for (const p of params) {
      const vals: Reading[] = [];
      for (const [i, t] of (values[p.code] ?? []).entries()) {
        if (!t.trim()) {
          vals.push(null);
          continue;
        }
        const n = parseNumberInput(t);
        if (n === null || n < p.valueMin || n > p.valueMax) {
          state.setMessage({ ok: false, text: `${p.label} ครั้งที่ ${i + 1}: ต้องเป็นตัวเลข ${p.valueMin}–${p.valueMax}` });
          return;
        }
        vals.push(n);
      }
      if (vals.some((v) => v !== null)) readings[p.code] = vals;
    }
    void state.save({ readings, note } satisfies EnvFormData["quality"]);
  }

  return (
    <div className="space-y-3">
      {params.map((p) => {
        const scheduled = isScheduledDay(p, day);
        return (
          <fieldset key={p.code} className={groupCls}>
            <legend className="px-1 text-sm font-semibold">
              {p.label}
              {p.unit && <span className="font-normal"> ({p.unit})</span>}
            </legend>
            <p className={hintCls}>
              ช่วงปกติ {normalRangeText(p)}
              {p.scheduleDow !== null && (
                <span className={scheduled ? "ml-1 font-medium text-brand-800 dark:text-brand-200" : "ml-1"}>
                  · ตรวจ {scheduleText(p)} {scheduled ? "(วันนี้ตามตาราง)" : "(วันนี้ไม่อยู่ในตาราง บันทึกได้ถ้าตรวจ)"}
                </span>
              )}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {Array.from({ length: p.readingsPerDay }, (_, i) => {
                const t = values[p.code]?.[i] ?? "";
                const n = parseNumberInput(t);
                const out = n !== null && isOutOfRange(p, n);
                return (
                  <label key={i} className={labelCls}>
                    <span>{p.readingsPerDay > 1 ? QUALITY_SLOTS[i] : "ค่าที่วัด"}</span>
                    <input
                      className={`${inputNum} ${out ? outCls : ""}`}
                      inputMode="decimal"
                      autoComplete="off"
                      value={t}
                      disabled={disabled}
                      aria-invalid={out || undefined}
                      onChange={(e) =>
                        setValues((s) => ({ ...s, [p.code]: (s[p.code] ?? []).map((x, j) => (j === i ? e.target.value : x)) }))
                      }
                    />
                    {out && <span className="text-xs font-medium text-red-700 dark:text-red-300">นอกช่วงปกติ</span>}
                  </label>
                );
              })}
            </div>
          </fieldset>
        );
      })}
      <NoteField value={note} onChange={setNote} disabled={disabled} />
      <FormFooter props={props} state={state} onSave={submit} />
    </div>
  );
}

// --- wastewater -------------------------------------------------------------------

type WwNum = "electricity" | "waterUsed" | "wastewaterIn" | "sludge";
const WW_LABELS: Record<WwNum, string> = {
  electricity: "ปริมาณการใช้ไฟฟ้าของระบบบำบัดน้ำเสีย (หน่วย)",
  waterUsed: "ปริมาณน้ำใช้ในทุกกิจกรรม (ลบ.ม.)",
  wastewaterIn: "ปริมาณน้ำเสียที่เข้าระบบบำบัด (ลบ.ม.)",
  sludge: "ปริมาณตะกอนส่วนเกินที่นำไปกำจัด (ลบ.ม.)",
};

function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled,
  label,
}: {
  value: T | null;
  options: { value: T; label: string; tone: string }[];
  onChange: (v: T | null) => void;
  disabled: boolean;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex overflow-hidden rounded-md border border-zinc-300 dark:border-zinc-700">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(active ? null : o.value)}
            className={`min-w-16 px-3 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-brand-600 disabled:opacity-60 ${
              active ? o.tone : "bg-surface hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const STATUS_OPTIONS: { value: "normal" | "abnormal"; label: string; tone: string }[] = [
  { value: "normal", label: "ปกติ", tone: "bg-emerald-600 text-white" },
  { value: "abnormal", label: "ผิดปกติ", tone: "bg-red-600 text-white" },
];

export function WastewaterForm(props: FormProps) {
  const { record, access } = props;
  const data = record?.form === "wastewater" ? record.data : undefined;
  const [nums, setNums] = useState<Record<WwNum, string>>(() => ({
    electricity: numText(data?.electricity),
    waterUsed: numText(data?.waterUsed),
    wastewaterIn: numText(data?.wastewaterIn),
    sludge: numText(data?.sludge),
  }));
  const [discharge, setDischarge] = useState<"yes" | "no" | null>(data?.discharge ?? null);
  const [chemicals, setChemicals] = useState(() =>
    (data?.chemicals ?? []).map((c) => ({ name: c.name, amount: numText(c.amount), unit: c.unit })),
  );
  const [equipment, setEquipment] = useState<Record<EquipmentKey, EquipmentStatus>>(
    () => Object.fromEntries(EQUIPMENT.map((e) => [e.key, data?.equipment[e.key] ?? null])) as Record<EquipmentKey, EquipmentStatus>,
  );
  const [otherEquipment, setOtherEquipment] = useState(data?.otherEquipment ?? "");
  const [problems, setProblems] = useState(data?.problems ?? "");
  const state = useEnvRecord({ ...props, form: "wastewater" });
  const disabled = !access.edit;

  function submit() {
    const parsed = parseNums(nums, WW_LABELS);
    if (!parsed.ok) {
      state.setMessage({ ok: false, text: `${parsed.label}: ต้องเป็นตัวเลขไม่ติดลบ` });
      return;
    }
    const chems: EnvFormData["wastewater"]["chemicals"] = [];
    for (const c of chemicals) {
      const amount = c.amount.trim() ? parseNumberInput(c.amount) : null;
      if (c.amount.trim() && (amount === null || amount < 0)) {
        state.setMessage({ ok: false, text: "ปริมาณสารเคมีต้องเป็นตัวเลข" });
        return;
      }
      if (!c.name.trim() && amount === null) continue;
      if (!c.name.trim()) {
        state.setMessage({ ok: false, text: "กรุณากรอกชื่อสารเคมี" });
        return;
      }
      chems.push({ name: c.name.trim(), amount, unit: c.unit.trim() });
    }
    if (equipment.other !== null && !otherEquipment.trim()) {
      state.setMessage({ ok: false, text: "กรุณาระบุชื่ออุปกรณ์ “อื่นๆ”" });
      return;
    }
    void state.save({
      ...parsed.nums,
      discharge,
      chemicals: chems,
      equipment,
      otherEquipment: otherEquipment.trim(),
      problems,
    } satisfies EnvFormData["wastewater"]);
  }

  const numField = (k: WwNum) => (
    <label key={k} className={labelCls}>
      <span>{WW_LABELS[k]}</span>
      <input
        className={inputNum}
        inputMode="decimal"
        autoComplete="off"
        value={nums[k]}
        disabled={disabled}
        onChange={(e) => setNums((s) => ({ ...s, [k]: e.target.value }))}
      />
    </label>
  );

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">{(["electricity", "waterUsed", "wastewaterIn"] as const).map(numField)}</div>
      <div className={groupCls}>
        <p className="text-sm font-semibold">การระบายน้ำทิ้งจากระบบ</p>
        <Segmented
          label="การระบายน้ำทิ้งจากระบบ"
          value={discharge}
          disabled={disabled}
          onChange={setDischarge}
          options={[
            { value: "yes", label: "ระบาย", tone: "bg-brand-700 text-white" },
            { value: "no", label: "ไม่ระบาย", tone: "bg-zinc-700 text-white" },
          ]}
        />
      </div>
      <div className={groupCls}>
        <p className="text-sm font-semibold">ปริมาณสารเคมีหรือสารชีวภาพที่ใช้</p>
        {chemicals.map((c, i) => (
          <div key={i} className="grid grid-cols-[1fr_6rem_5rem_auto] items-end gap-2">
            <label className={labelCls}>
              <span>ชื่อ</span>
              <input
                className={`${fieldCls} py-2`}
                maxLength={ENV_LIMITS.chemicalName}
                value={c.name}
                disabled={disabled}
                onChange={(e) => setChemicals((s) => s.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
              />
            </label>
            <label className={labelCls}>
              <span>ปริมาณ</span>
              <input
                className={inputNum}
                inputMode="decimal"
                value={c.amount}
                disabled={disabled}
                onChange={(e) => setChemicals((s) => s.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))}
              />
            </label>
            <label className={labelCls}>
              <span>หน่วย</span>
              <input
                className={`${fieldCls} py-2`}
                maxLength={ENV_LIMITS.chemicalUnit}
                value={c.unit}
                disabled={disabled}
                onChange={(e) => setChemicals((s) => s.map((x, j) => (j === i ? { ...x, unit: e.target.value } : x)))}
              />
            </label>
            <button
              type="button"
              className={`${btnOutline} py-2`}
              disabled={disabled}
              aria-label={`ลบสารเคมีแถว ${i + 1}`}
              onClick={() => setChemicals((s) => s.filter((_, j) => j !== i))}
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        ))}
        {chemicals.length < ENV_LIMITS.chemicals && (
          <button
            type="button"
            className={btnOutline}
            disabled={disabled}
            onClick={() => setChemicals((s) => [...s, { name: "", amount: "", unit: "" }])}
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            เพิ่มสารเคมี
          </button>
        )}
      </div>
      <div className={groupCls}>
        <p className="text-sm font-semibold">การทำงานของระบบ</p>
        <ul className="space-y-2">
          {EQUIPMENT.map((e) => (
            <li key={e.key} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs">{e.label}</span>
              <Segmented
                label={e.label}
                value={equipment[e.key]}
                disabled={disabled}
                options={STATUS_OPTIONS}
                onChange={(v) => setEquipment((s) => ({ ...s, [e.key]: v }))}
              />
            </li>
          ))}
        </ul>
        <label className={labelCls}>
          <span>อื่นๆ (ระบุชื่ออุปกรณ์)</span>
          <input
            className={`${fieldCls} py-2`}
            maxLength={ENV_LIMITS.otherEquipment}
            value={otherEquipment}
            disabled={disabled}
            onChange={(e) => setOtherEquipment(e.target.value)}
          />
        </label>
      </div>
      {numField("sludge")}
      <label className={labelCls}>
        <span>ปัญหาอุปสรรคและแนวทางแก้ไข</span>
        <textarea
          className={`${fieldCls} min-h-20`}
          maxLength={ENV_LIMITS.problems}
          value={problems}
          disabled={disabled}
          onChange={(e) => setProblems(e.target.value)}
        />
      </label>
      <FormFooter props={props} state={state} onSave={submit} />
    </div>
  );
}

// --- meters -----------------------------------------------------------------------

export function MeterForm(
  props: FormProps & { monthRecords: EnvRecordWithNames[]; priorMeters: PriorMeterReadings },
) {
  const { record, access, day, monthRecords, priorMeters } = props;
  const data = record?.form === "meter" ? record.data : undefined;
  const [readings, setReadings] = useState<Record<MeterKey, string>>(
    () => Object.fromEntries(METERS.map((m) => [m.key, numText(data?.readings[m.key])])) as Record<MeterKey, string>,
  );
  const [reset, setReset] = useState<Record<MeterKey, boolean>>(
    () => Object.fromEntries(METERS.map((m) => [m.key, data?.reset[m.key] ?? false])) as Record<MeterKey, boolean>,
  );
  const [note, setNote] = useState(data?.note ?? "");
  const state = useEnvRecord({ ...props, form: "meter" });
  const disabled = !access.edit;

  // Preview: earlier meter forms of the month + this draft (same rules as the dashboard).
  const earlier = monthRecords
    .filter((r): r is Extract<EnvRecordWithNames, { form: "meter" }> => r.form === "meter" && r.day < day)
    .map((r) => ({ day: r.day, data: r.data }))
    .sort((a, b) => a.day.localeCompare(b.day));
  const draftNums = Object.fromEntries(
    METERS.map((m) => {
      const n = parseNumberInput(readings[m.key]);
      return [m.key, n !== null && n >= 0 ? n : null];
    }),
  ) as Record<MeterKey, Reading>;
  const draft: MeterData = { readings: draftNums, reset, note };
  const usage = meterUsage([...earlier, { day, data: draft }], priorMeters).filter((u) => u.day === day);
  const total = usage.reduce((s, u) => s + (u.units ?? 0), 0);
  const labels = Object.fromEntries(METERS.map((m) => [m.key, m.label])) as Record<MeterKey, string>;

  function submit() {
    const parsed = parseNums(readings, labels);
    if (!parsed.ok) {
      state.setMessage({ ok: false, text: `${parsed.label}: ต้องเป็นตัวเลขไม่ติดลบ` });
      return;
    }
    void state.save({ readings: parsed.nums, reset, note } satisfies EnvFormData["meter"]);
  }

  const usageText = (key: MeterKey): ReactNode => {
    const u = usage.find((x) => x.meter === key);
    if (!u) return "-";
    if (u.flag === "decrease") return <span className="text-red-700 dark:text-red-300">น้อยกว่าครั้งก่อน (ตรวจสอบ หรือติ๊กมาตรเริ่มใหม่)</span>;
    if (u.flag === "first") return "ไม่มีเลขมาตรครั้งก่อน";
    return `${u.units} หน่วย${u.spanDays > 1 ? ` (รวม ${u.spanDays} วัน)` : ""}${u.flag === "reset" ? " (มาตรเริ่มใหม่)" : ""}`;
  };

  return (
    <div className="space-y-3">
      {METERS.map((m) => (
        <fieldset key={m.key} className={groupCls}>
          <legend className="px-1 text-sm font-semibold">{m.label}</legend>
          <div className="grid grid-cols-2 items-end gap-2">
            <label className={labelCls}>
              <span>เลขมาตร</span>
              <input
                className={inputNum}
                inputMode="decimal"
                autoComplete="off"
                value={readings[m.key]}
                disabled={disabled}
                onChange={(e) => setReadings((s) => ({ ...s, [m.key]: e.target.value }))}
              />
            </label>
            <label className="flex items-center gap-2 py-2 text-xs">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={reset[m.key]}
                disabled={disabled}
                onChange={(e) => setReset((s) => ({ ...s, [m.key]: e.target.checked }))}
              />
              มาตรเริ่มใหม่ / เปลี่ยนมาตร
            </label>
          </div>
          <p className={hintCls}>หน่วยที่ใช้: {usageText(m.key)}</p>
        </fieldset>
      ))}
      <p className="text-sm font-semibold">รวมหน่วย {Math.round(total * 1000) / 1000}</p>
      <NoteField value={note} onChange={setNote} disabled={disabled} />
      <FormFooter props={props} state={state} onSave={submit} />
    </div>
  );
}

// --- pumps ------------------------------------------------------------------------

interface PumpDraft {
  on: string;
  off: string;
  v1: string;
  v2: string;
  v3: string;
}

export function PumpForm(props: FormProps) {
  const { record, access } = props;
  const data = record?.form === "pump" ? record.data : undefined;
  const [pumps, setPumps] = useState<Record<PumpKey, PumpDraft>>(
    () =>
      Object.fromEntries(
        PUMPS.map((p) => {
          const e = data?.pumps[p.key];
          return [p.key, { on: e?.on ?? "", off: e?.off ?? "", v1: numText(e?.v1), v2: numText(e?.v2), v3: numText(e?.v3) }];
        }),
      ) as Record<PumpKey, PumpDraft>,
  );
  const [note, setNote] = useState(data?.note ?? "");
  const state = useEnvRecord({ ...props, form: "pump" });
  const disabled = !access.edit;
  const set = (key: PumpKey, field: keyof PumpDraft, value: string) =>
    setPumps((s) => ({ ...s, [key]: { ...s[key], [field]: value } }));

  function submit() {
    const out = {} as EnvFormData["pump"]["pumps"];
    for (const p of PUMPS) {
      const d = pumps[p.key];
      const parsed = parseNums(
        { v1: d.v1, v2: d.v2, v3: d.v3 },
        { v1: `${p.label} เฟส 1`, v2: `${p.label} เฟส 2`, v3: `${p.label} เฟส 3` },
      );
      if (!parsed.ok) {
        state.setMessage({ ok: false, text: `${parsed.label}: ต้องเป็นตัวเลขไม่ติดลบ` });
        return;
      }
      out[p.key] = { on: d.on || null, off: d.off || null, ...parsed.nums };
    }
    void state.save({ pumps: out, note } satisfies EnvFormData["pump"]);
  }

  return (
    <div className="space-y-3">
      {PUMPS.map((p) => {
        const d = pumps[p.key];
        const hours = pumpRunHours(d.on || null, d.off || null);
        return (
          <fieldset key={p.key} className={groupCls}>
            <legend className="px-1 text-sm font-semibold">{p.label}</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className={labelCls}>
                <span>เวลาเปิด</span>
                <input type="time" className={`${fieldCls} py-2`} value={d.on} disabled={disabled} onChange={(e) => set(p.key, "on", e.target.value)} />
              </label>
              <label className={labelCls}>
                <span>เวลาปิด</span>
                <input type="time" className={`${fieldCls} py-2`} value={d.off} disabled={disabled} onChange={(e) => set(p.key, "off", e.target.value)} />
              </label>
            </div>
            <p className={hintCls}>
              ชั่วโมงทำงาน: {hours === null ? "-" : `${hours} ชม.`}
              {hours !== null && d.off < d.on && " (ปิดหลังเที่ยงคืน)"}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(["v1", "v2", "v3"] as const).map((f, i) => (
                <label key={f} className={labelCls}>
                  <span>เฟส {i + 1} (V)</span>
                  <input
                    className={inputNum}
                    inputMode="decimal"
                    autoComplete="off"
                    value={d[f]}
                    disabled={disabled}
                    onChange={(e) => set(p.key, f, e.target.value)}
                  />
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
      <NoteField value={note} onChange={setNote} disabled={disabled} />
      <FormFooter props={props} state={state} onSave={submit} />
    </div>
  );
}
