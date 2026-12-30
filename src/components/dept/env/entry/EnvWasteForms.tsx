"use client";

import { useState } from "react";
import Link from "next/link";
import { parseNumberInput } from "@/components/erp/erp-client";
import { inputCls, labelCls } from "@/components/erp/ui";
import { formatNumber } from "@/components/kpi/format";
import {
  ENV_WASTE_LIMITS,
  ENV_WASTE_SETTINGS_PATH,
  SITE_TYPES,
  SITE_TYPE_LABELS,
  SPLIT_PARTS,
  WASTE_UNIT_LABELS,
  type HazardExtra,
  type InfectiousUnitValue,
  type SplitPart,
  type WasteFormData,
  type WasteItem,
  type WasteItemKind,
} from "@/lib/dept/env-waste-types";
import { isCollectionDay } from "@/lib/dept/env-waste-view";
import { FormFooter, NoteField, type FormProps } from "./EnvForms";
import { useEnvRecord } from "./useEnvRecord";

/**
 * The four daily waste forms (section "waste") as phone-friendly forms.
 * Inputs are 16px on phones (no iOS zoom) and 12px from `sm`. Numbers are
 * typed as text (inputMode decimal) and parsed here; the server validates
 * everything again (src/lib/dept/env-waste-items.ts).
 */

/** Input: 16px on phones, 12px from sm. */
export const wasteInputCls = inputCls.replace("text-xs", "text-base sm:text-xs");
const inputNum = `${wasteInputCls} py-2 text-right tabular-nums`;
const hintCls = "text-xs text-zinc-600 dark:text-zinc-400";
const groupCls = "space-y-2 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800";
const numText = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
const round3 = (n: number) => Math.round(n * 1000) / 1000;

type WasteFormProps = FormProps & { items: WasteItem[] };

/** Active items of a kind + inactive ones that still hold a value in this record. */
function visibleItems(items: WasteItem[], kind: WasteItemKind, used: Record<string, unknown> | undefined): WasteItem[] {
  return items.filter((i) => i.kind === kind && (i.active || (used && used[i.code] !== undefined)));
}

const itemLabel = (i: WasteItem) => (i.active ? i.label : `${i.label} (ปิดใช้งาน)`);

/** Parse one text input: null = blank, number, or an error message. */
function parseValue(t: string, label: string, max: number, whole = false): { ok: true; n: number | null } | { ok: false; text: string } {
  const s = t.trim();
  if (!s) return { ok: true, n: null };
  const n = parseNumberInput(s);
  if (n === null || n < 0 || n > max) return { ok: false, text: `${label}: ต้องเป็นตัวเลข 0–${formatNumber(max)}` };
  if (whole && !Number.isInteger(n)) return { ok: false, text: `${label}: ต้องเป็นจำนวนเต็ม` };
  if (!whole && !/^\d+(\.\d{1,3})?$/.test(s.replace(/,/g, ""))) return { ok: false, text: `${label}: ทศนิยมไม่เกิน 3 ตำแหน่ง` };
  return { ok: true, n };
}

function NumField({
  label,
  value,
  onChange,
  disabled,
  unit = "กก.",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
  unit?: string;
}) {
  return (
    <label className={labelCls}>
      <span>
        {label} <span className="text-zinc-600 dark:text-zinc-400">({unit})</span>
      </span>
      <input
        className={inputNum}
        inputMode="decimal"
        autoComplete="off"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function TotalLine({ label, value, unit = "กก." }: { label: string; value: number; unit?: string }) {
  return (
    <p className="flex justify-between rounded-md bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-900 dark:bg-brand-900/30 dark:text-brand-100">
      <span>{label}</span>
      <span className="tabular-nums">
        {formatNumber(value)} {unit}
      </span>
    </p>
  );
}

const sumTexts = (texts: string[]) => round3(texts.reduce((s, t) => s + Math.max(0, parseNumberInput(t) ?? 0), 0));

// --- general --------------------------------------------------------------------

export function GeneralWasteForm(props: FormProps) {
  const { record, access } = props;
  const data = record?.form === "general" ? record.data : undefined;
  const [morning, setMorning] = useState(numText(data?.morning));
  const [afternoon, setAfternoon] = useState(numText(data?.afternoon));
  const [note, setNote] = useState(data?.note ?? "");
  const state = useEnvRecord({ ...props, form: "general" });
  const disabled = !access.edit;

  function submit() {
    const m = parseValue(morning, "รอบเช้า", 100_000);
    if (!m.ok) return state.setMessage({ ok: false, text: m.text });
    const a = parseValue(afternoon, "รอบบ่าย", 100_000);
    if (!a.ok) return state.setMessage({ ok: false, text: a.text });
    void state.save({ morning: m.n, afternoon: a.n, note } satisfies WasteFormData["general"]);
  }

  return (
    <div className="space-y-3">
      <p className={hintCls}>มูลฝอยทั่วไป ชั่งน้ำหนักรอบเช้าและรอบบ่าย (กก.) ช่องว่าง = ไม่ได้ชั่ง</p>
      <div className="grid grid-cols-2 gap-2">
        <NumField label="รอบเช้า" value={morning} onChange={setMorning} disabled={disabled} />
        <NumField label="รอบบ่าย" value={afternoon} onChange={setAfternoon} disabled={disabled} />
      </div>
      <TotalLine label="รวมทั้งวัน" value={sumTexts([morning, afternoon])} />
      <NoteField value={note} onChange={setNote} disabled={disabled} />
      <FormFooter props={props} state={state} onSave={submit} />
    </div>
  );
}

// --- infectious -----------------------------------------------------------------

type UnitTexts = Partial<Record<SplitPart | "total", string>>;

export function InfectiousWasteForm(props: WasteFormProps) {
  const { record, access, items } = props;
  const data = record?.form === "infectious" ? record.data : undefined;
  const units = visibleItems(items, "unit", data?.units);
  const [values, setValues] = useState<Record<string, UnitTexts>>(() =>
    Object.fromEntries(
      units.map((u) => {
        const v: InfectiousUnitValue = data?.units[u.code] ?? {};
        const texts: UnitTexts = u.split
          ? { flesh: numText(v.flesh), needle: numText(v.needle), glass: numText(v.glass) }
          : { total: numText(v.total) };
        return [u.code, texts];
      }),
    ),
  );
  const [note, setNote] = useState(data?.note ?? "");
  const state = useEnvRecord({ ...props, form: "infectious" });
  const disabled = !access.edit;
  const set = (code: string, part: SplitPart | "total", v: string) =>
    setValues((s) => ({ ...s, [code]: { ...s[code], [part]: v } }));

  function submit() {
    const out: WasteFormData["infectious"]["units"] = {};
    for (const u of units) {
      const texts = values[u.code] ?? {};
      const v: InfectiousUnitValue = {};
      const parts = u.split ? SPLIT_PARTS.map((p) => ({ key: p.key, label: `${u.label} (${p.label})` })) : [{ key: "total" as const, label: u.label }];
      for (const p of parts) {
        const r = parseValue(texts[p.key] ?? "", p.label, u.valueMax);
        if (!r.ok) return state.setMessage({ ok: false, text: r.text });
        if (r.n !== null) v[p.key] = r.n;
      }
      if (Object.keys(v).length > 0) out[u.code] = v;
    }
    void state.save({ units: out, note } satisfies WasteFormData["infectious"]);
  }

  const total = sumTexts(Object.values(values).flatMap((t) => Object.values(t).filter((x): x is string => typeof x === "string")));

  return (
    <div className="space-y-3">
      <p className={hintCls}>ขยะติดเชื้อแต่ละหน่วยงาน (กก.) · หน่วยงานที่ชั่งแยก กรอกเนื้อ / เข็ม / แก้ว · ช่องว่าง = ไม่มีหรือไม่ได้ชั่ง</p>
      {units.length === 0 && <p className={hintCls}>ยังไม่มีรายชื่อหน่วยงาน (ผู้ดูแล ERP เพิ่มได้ที่หน้าตั้งค่ารายการขยะ)</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {units.map((u) => {
          const texts = values[u.code] ?? {};
          return (
            <fieldset key={u.code} className={groupCls}>
              <legend className="px-1 text-sm font-semibold">{itemLabel(u)}</legend>
              {u.split ? (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    {SPLIT_PARTS.map((p) => (
                      <NumField
                        key={p.key}
                        label={p.label}
                        value={texts[p.key] ?? ""}
                        onChange={(v) => set(u.code, p.key, v)}
                        disabled={disabled}
                      />
                    ))}
                  </div>
                  <p className={`${hintCls} text-right`}>
                    รวม {formatNumber(sumTexts(SPLIT_PARTS.map((p) => texts[p.key] ?? "")))} กก.
                  </p>
                </>
              ) : (
                <NumField label="น้ำหนัก" value={texts.total ?? ""} onChange={(v) => set(u.code, "total", v)} disabled={disabled} />
              )}
            </fieldset>
          );
        })}
      </div>
      <TotalLine label="รวมขยะติดเชื้อในโรงพยาบาล" value={total} />
      <NoteField value={note} onChange={setNote} disabled={disabled} />
      <FormFooter props={props} state={state} onSave={submit} />
    </div>
  );
}

// --- hazard ---------------------------------------------------------------------

export function HazardWasteForm(props: WasteFormProps) {
  const { record, access, items } = props;
  const data = record?.form === "hazard" ? record.data : undefined;
  const hazards = visibleItems(items, "hazard", data?.items);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(hazards.map((h) => [h.code, numText(data?.items[h.code])])),
  );
  const [extra, setExtra] = useState(() =>
    Array.from({ length: ENV_WASTE_LIMITS.extras }, (_, i) => {
      const x: HazardExtra | undefined = data?.extra[i];
      return { label: x?.label ?? "", unit: x?.unit ?? "", amount: numText(x?.amount) };
    }),
  );
  const [note, setNote] = useState(data?.note ?? "");
  const state = useEnvRecord({ ...props, form: "hazard" });
  const disabled = !access.edit;

  function submit() {
    const out: Record<string, number> = {};
    for (const h of hazards) {
      const r = parseValue(values[h.code] ?? "", h.label, h.valueMax, h.unit !== "kg");
      if (!r.ok) return state.setMessage({ ok: false, text: r.text });
      if (r.n !== null) out[h.code] = r.n;
    }
    const extras: HazardExtra[] = [];
    for (const [i, x] of extra.entries()) {
      const r = parseValue(x.amount, x.label || `รายการเพิ่มเติม ${i + 1}`, 100_000);
      if (!r.ok) return state.setMessage({ ok: false, text: r.text });
      if (!x.label.trim() && r.n === null) continue;
      if (!x.label.trim()) return state.setMessage({ ok: false, text: `รายการเพิ่มเติม ${i + 1}: กรุณากรอกชื่อรายการ` });
      extras.push({ label: x.label.trim(), unit: x.unit.trim(), amount: r.n });
    }
    void state.save({ items: out, extra: extras, note } satisfies WasteFormData["hazard"]);
  }

  const kgTotal = sumTexts(hazards.filter((h) => h.unit === "kg").map((h) => values[h.code] ?? ""));

  return (
    <div className="space-y-3">
      <p className={hintCls}>ขยะอันตรายประจำวัน · หน่วยตามแบบฟอร์ม (กก. / ชิ้น / หลอด) · ชิ้นและหลอดกรอกเป็นจำนวนเต็ม</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {hazards.map((h) => (
          <NumField
            key={h.code}
            label={itemLabel(h)}
            unit={WASTE_UNIT_LABELS[h.unit]}
            value={values[h.code] ?? ""}
            onChange={(v) => setValues((s) => ({ ...s, [h.code]: v }))}
            disabled={disabled}
          />
        ))}
      </div>
      <fieldset className={groupCls}>
        <legend className="px-1 text-sm font-semibold">รายการเพิ่มเติม (ช่องว่างในแบบฟอร์ม)</legend>
        {extra.map((x, i) => (
          <div key={i} className="grid grid-cols-[1fr_5rem_6rem] gap-2">
            <label className={labelCls}>
              <span>ชื่อรายการ {i + 1}</span>
              <input
                className={wasteInputCls}
                maxLength={ENV_WASTE_LIMITS.extraLabel}
                value={x.label}
                disabled={disabled}
                onChange={(e) => setExtra((s) => s.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))}
              />
            </label>
            <label className={labelCls}>
              <span>หน่วย</span>
              <input
                className={wasteInputCls}
                maxLength={ENV_WASTE_LIMITS.extraUnit}
                placeholder="กก."
                value={x.unit}
                disabled={disabled}
                onChange={(e) => setExtra((s) => s.map((y, j) => (j === i ? { ...y, unit: e.target.value } : y)))}
              />
            </label>
            <label className={labelCls}>
              <span>ปริมาณ</span>
              <input
                className={inputNum}
                inputMode="decimal"
                autoComplete="off"
                value={x.amount}
                disabled={disabled}
                onChange={(e) => setExtra((s) => s.map((y, j) => (j === i ? { ...y, amount: e.target.value } : y)))}
              />
            </label>
          </div>
        ))}
      </fieldset>
      <TotalLine label="รวมรายการที่ชั่งเป็น กก." value={kgTotal} />
      <NoteField value={note} onChange={setNote} disabled={disabled} />
      <FormFooter props={props} state={state} onSave={submit} />
    </div>
  );
}

// --- external sites (Tuesday round) -----------------------------------------------

export function PcuWasteForm(props: WasteFormProps) {
  const { record, access, items, day } = props;
  const data = record?.form === "pcu" ? record.data : undefined;
  const sites = visibleItems(items, "site", data?.sites);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(sites.map((s) => [s.code, numText(data?.sites[s.code])])),
  );
  const [note, setNote] = useState(data?.note ?? "");
  const state = useEnvRecord({ ...props, form: "pcu" });
  const disabled = !access.edit;
  const tuesday = isCollectionDay(day);

  function submit() {
    const out: Record<string, number> = {};
    for (const s of sites) {
      const r = parseValue(values[s.code] ?? "", s.label, s.valueMax);
      if (!r.ok) return state.setMessage({ ok: false, text: r.text });
      if (r.n !== null) out[s.code] = r.n;
    }
    void state.save({ sites: out, note } satisfies WasteFormData["pcu"]);
  }

  return (
    <div className="space-y-3">
      <p className={tuesday ? hintCls : "rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"}>
        {tuesday
          ? "วันอังคาร: วันเก็บขยะติดเชื้อจาก รพ.สต./คลินิก กรอกน้ำหนัก (กก.) ของแต่ละแห่ง"
          : "วันนี้ไม่ใช่วันอังคาร (วันเก็บตามรอบ) บันทึกได้ถ้าเก็บจริง โปรดตรวจสอบวันที่"}
      </p>
      {sites.length === 0 ? (
        <p className={hintCls}>
          ยังไม่มีรายชื่อหน่วยบริการ ผู้ดูแล ERP เพิ่มได้ที่{" "}
          <Link href={ENV_WASTE_SETTINGS_PATH} className="text-brand-800 underline dark:text-brand-200">
            หน้าตั้งค่ารายการขยะ
          </Link>
        </p>
      ) : (
        SITE_TYPES.filter((t) => sites.some((s) => s.siteType === t)).map((t) => (
          <fieldset key={t} className={groupCls}>
            <legend className="px-1 text-sm font-semibold">{SITE_TYPE_LABELS[t]}</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {sites
                .filter((s) => s.siteType === t)
                .map((s) => (
                  <NumField
                    key={s.code}
                    label={itemLabel(s)}
                    value={values[s.code] ?? ""}
                    onChange={(v) => setValues((x) => ({ ...x, [s.code]: v }))}
                    disabled={disabled}
                  />
                ))}
            </div>
          </fieldset>
        ))
      )}
      <TotalLine label="รวมขยะติดเชื้อจาก รพ.สต./คลินิก" value={sumTexts(Object.values(values))} />
      <NoteField value={note} onChange={setNote} disabled={disabled} />
      <FormFooter props={props} state={state} onSave={submit} />
    </div>
  );
}
