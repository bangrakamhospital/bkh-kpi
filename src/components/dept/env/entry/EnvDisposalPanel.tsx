"use client";

import { useState } from "react";
import { CheckCircle2, Pencil, Plus, Save, ShieldCheck, Trash2, X } from "lucide-react";
import { ErpClientError, erpFetch, fmtDateTime, newIdempotencyKey, parseNumberInput } from "@/components/erp/erp-client";
import { btnDanger, btnOutline, btnPrimary, btnSuccess, BusyIcon, labelCls } from "@/components/erp/ui";
import { formatNumber, formatThaiDate } from "@/components/kpi/format";
import type { EnvAccess } from "@/lib/dept/env-types";
import { ENV_WASTE_LIMITS, type WasteDisposal, type WasteItem } from "@/lib/dept/env-waste-types";
import { gapOf } from "@/lib/dept/env-waste-view";
import { wasteInputCls } from "./EnvWasteForms";

/**
 * ทะเบียนส่งขยะติดเชื้อไปกำจัด of one month: list + add / edit form.
 * ผู้ส่ง = the logged-in account (never typed); baht is shown to any
 * approved login. Create is idempotent (one key per submission), edit /
 * delete / verify send the version read. Weighed (hospital units +
 * external sites of the month) vs disposed is shown for checking.
 */

const baht = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hintCls = "text-xs text-zinc-600 dark:text-zinc-400";
const errorText = (err: unknown) => (err instanceof ErpClientError ? err.message : "บันทึกไม่สำเร็จ กรุณาลองใหม่");

interface Draft {
  day: string;
  bookNo: string;
  docNo: string;
  contractorId: string;
  weightKg: string;
  amount: string;
  note: string;
}

export function EnvDisposalPanel({
  month,
  today,
  defaultDay,
  disposals,
  items,
  access,
  weighedKg,
  onChange,
}: {
  month: string;
  today: string;
  defaultDay: string;
  disposals: WasteDisposal[];
  items: WasteItem[];
  access: EnvAccess;
  /** Infectious kg weighed in the month (hospital units + external sites). */
  weighedKg: number;
  onChange: (next: WasteDisposal[]) => void;
}) {
  const contractors = items.filter((i) => i.kind === "contractor");
  const activeContractors = contractors.filter((c) => c.active);
  const [editing, setEditing] = useState<WasteDisposal | "new" | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [createKey, setCreateKey] = useState(() => newIdempotencyKey());
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const disposedKg = Math.round(disposals.reduce((s, d) => s + d.weightKg, 0) * 1000) / 1000;
  const totalBaht = disposals.reduce((s, d) => s + (d.amount ?? 0), 0);
  const gap = gapOf(disposedKg, weighedKg);
  const monthEnd = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const maxDay = today < monthEnd ? today : monthEnd;
  const sorted = [...disposals].sort((a, b) => a.day.localeCompare(b.day) || a.docNo.localeCompare(b.docNo));

  function open(d: WasteDisposal | "new") {
    setMessage(null);
    setEditing(d);
    setDraft(
      d === "new"
        ? {
            day: defaultDay,
            bookNo: sorted.at(-1)?.bookNo ?? "",
            docNo: "",
            contractorId: activeContractors[0] ? String(activeContractors[0].id) : "",
            weightKg: "",
            amount: "",
            note: "",
          }
        : {
            day: d.day,
            bookNo: d.bookNo,
            docNo: d.docNo,
            contractorId: d.contractorId === null ? "" : String(d.contractorId),
            weightKg: String(d.weightKg),
            amount: d.amount === null ? "" : String(d.amount),
            note: d.note,
          },
    );
  }

  async function run(kind: string, fn: () => Promise<void>, okText: string) {
    setBusy(kind);
    setMessage(null);
    try {
      await fn();
      setMessage({ ok: true, text: okText });
    } catch (err) {
      setMessage({ ok: false, text: errorText(err) });
    } finally {
      setBusy(null);
    }
  }

  function save() {
    if (!draft || !editing) return;
    if (!draft.day.startsWith(month) || draft.day > today) {
      setMessage({ ok: false, text: "วันที่ต้องอยู่ในเดือนที่เลือกและไม่เกินวันนี้" });
      return;
    }
    if (!draft.docNo.trim()) {
      setMessage({ ok: false, text: "กรุณากรอกเลขที่ใบส่งของ" });
      return;
    }
    const weightKg = parseNumberInput(draft.weightKg);
    if (weightKg === null || weightKg <= 0) {
      setMessage({ ok: false, text: "น้ำหนักต้องเป็นตัวเลขมากกว่า 0 (กก.)" });
      return;
    }
    const amount = draft.amount.trim() ? parseNumberInput(draft.amount) : null;
    if (draft.amount.trim() && (amount === null || amount < 0)) {
      setMessage({ ok: false, text: "จำนวนเงินต้องเป็นตัวเลขไม่ติดลบ" });
      return;
    }
    const body = {
      day: draft.day,
      bookNo: draft.bookNo.trim(),
      docNo: draft.docNo.trim(),
      contractorId: draft.contractorId ? Number(draft.contractorId) : null,
      weightKg,
      amount,
      note: draft.note,
    };
    void run(
      "save",
      async () => {
        if (editing === "new") {
          const res = await erpFetch<{ disposal: WasteDisposal }>("/api/dept/env/disposals", {
            method: "POST",
            body: { ...body, idempotencyKey: createKey },
          });
          setCreateKey(newIdempotencyKey());
          onChange([...disposals.filter((d) => d.id !== res.disposal.id), res.disposal]);
        } else {
          const res = await erpFetch<{ disposal: WasteDisposal }>(`/api/dept/env/disposals/${editing.id}`, {
            method: "PATCH",
            body: { ...body, version: editing.version },
          });
          onChange(disposals.map((d) => (d.id === res.disposal.id ? res.disposal : d)));
        }
        setEditing(null);
        setDraft(null);
      },
      "บันทึกแล้ว",
    );
  }

  function remove(d: WasteDisposal) {
    if (!window.confirm(`ลบรายการส่งกำจัดเลขที่ ${d.docNo}? (ประวัติยังเก็บไว้ในระบบ)`)) return;
    void run(
      `delete-${d.id}`,
      async () => {
        await erpFetch(`/api/dept/env/disposals/${d.id}`, { method: "DELETE", body: { version: d.version } });
        onChange(disposals.filter((x) => x.id !== d.id));
      },
      "ลบแล้ว",
    );
  }

  function verify(d: WasteDisposal) {
    void run(
      `verify-${d.id}`,
      async () => {
        const res = await erpFetch<{ disposal: WasteDisposal }>(`/api/dept/env/disposals/${d.id}/verify`, {
          method: "POST",
          body: { version: d.version },
        });
        onChange(disposals.map((x) => (x.id === res.disposal.id ? res.disposal : x)));
      },
      "ยืนยันแล้ว",
    );
  }

  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setDraft((s) => (s ? { ...s, [k]: e.target.value } : s));
  const editContractors =
    editing && editing !== "new" && editing.contractorId !== null && !activeContractors.some((c) => c.id === editing.contractorId)
      ? [...activeContractors, ...contractors.filter((c) => c.id === editing.contractorId)]
      : activeContractors;

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        {[
          { label: "ชั่งรวม (ในโรงพยาบาล + รพ.สต.)", value: `${formatNumber(weighedKg)} กก.` },
          { label: `ส่งกำจัด (${formatNumber(disposals.length)} ครั้ง)`, value: `${formatNumber(disposedKg)} กก.` },
          {
            label: "ส่วนต่าง (ส่ง − ชั่ง)",
            value:
              gap.gapKg === null
                ? "-"
                : `${gap.gapKg > 0 ? "+" : ""}${formatNumber(gap.gapKg)} กก.${gap.gapPct !== null ? ` (${formatNumber(gap.gapPct)}%)` : ""}`,
          },
          { label: "ค่ากำจัดรวม", value: `${baht.format(totalBaht)} บาท` },
        ].map((x) => (
          <div key={x.label} className="rounded-lg bg-brand-50 p-2 dark:bg-brand-900/30">
            <dt className="text-zinc-600 dark:text-zinc-400">{x.label}</dt>
            <dd className="text-sm font-semibold tabular-nums">{x.value}</dd>
          </div>
        ))}
      </dl>

      {sorted.length === 0 ? (
        <p className={hintCls}>ยังไม่มีรายการส่งกำจัดในเดือนนี้</p>
      ) : (
        <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {sorted.map((d) => (
            <li key={d.id} className="space-y-1 p-3 text-xs">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-semibold">
                  {formatThaiDate(d.day)} · {d.bookNo ? `เล่มที่ ${d.bookNo} ` : ""}เลขที่ {d.docNo}
                </span>
                <span className="text-sm font-semibold tabular-nums">
                  {formatNumber(d.weightKg)} กก.{d.amount !== null && ` · ${baht.format(d.amount)} บาท`}
                </span>
              </div>
              <p className={hintCls}>
                {d.contractor || "ไม่ระบุผู้รับกำจัด"} · ผู้ส่ง {d.createdByName}
                {d.enteredByName !== d.createdByName && ` · แก้ไขล่าสุด ${d.enteredByName}`} · {fmtDateTime(d.updatedAt)}
                {d.verifiedByName ? (
                  <span className="ml-1 inline-flex items-center gap-1 font-medium text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                    ผู้ควบคุม {d.verifiedByName}
                  </span>
                ) : (
                  " · ยังไม่ได้ยืนยัน"
                )}
              </p>
              {d.note && <p className="whitespace-pre-line">{d.note}</p>}
              {access.edit && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button type="button" className={`${btnOutline} py-2`} disabled={busy !== null} onClick={() => open(d)}>
                    <Pencil aria-hidden="true" className="h-4 w-4" />
                    แก้ไข
                  </button>
                  <button type="button" className={`${btnDanger} py-2`} disabled={busy !== null} onClick={() => remove(d)}>
                    <BusyIcon busy={busy === `delete-${d.id}`} icon={Trash2} />
                    ลบ
                  </button>
                  {access.verify && !d.verifiedByName && !d.mine && (
                    <button type="button" className={`${btnSuccess} py-2`} disabled={busy !== null} onClick={() => verify(d)}>
                      <BusyIcon busy={busy === `verify-${d.id}`} icon={ShieldCheck} />
                      ยืนยัน (ผู้ควบคุม)
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {message && !draft && (
        <p role={message.ok ? "status" : "alert"} className={`text-xs ${message.ok ? "text-emerald-800 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
          {message.text}
        </p>
      )}

      {access.edit && !draft && (
        <button type="button" className={`${btnPrimary} px-4 py-2`} onClick={() => open("new")}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          เพิ่มรายการส่งกำจัด
        </button>
      )}

      {draft && editing && (
        <fieldset className="space-y-2 rounded-lg border border-brand-300 p-3 dark:border-brand-800">
          <legend className="px-1 text-sm font-semibold">{editing === "new" ? "เพิ่มรายการส่งกำจัด" : `แก้ไขเลขที่ ${editing.docNo}`}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <label className={labelCls}>
              <span>วันที่ส่ง</span>
              <input type="date" className={wasteInputCls} min={`${month}-01`} max={maxDay} value={draft.day} onChange={set("day")} />
            </label>
            <label className={labelCls}>
              <span>เล่มที่</span>
              <input className={wasteInputCls} maxLength={ENV_WASTE_LIMITS.bookNo} value={draft.bookNo} onChange={set("bookNo")} />
            </label>
            <label className={labelCls}>
              <span>เลขที่ใบส่งของ *</span>
              <input className={wasteInputCls} maxLength={ENV_WASTE_LIMITS.docNo} value={draft.docNo} onChange={set("docNo")} />
            </label>
            <label className={labelCls}>
              <span>น้ำหนัก (กก.) *</span>
              <input className={`${wasteInputCls} text-right tabular-nums`} inputMode="decimal" autoComplete="off" value={draft.weightKg} onChange={set("weightKg")} />
            </label>
            <label className={labelCls}>
              <span>จำนวนเงิน (บาท)</span>
              <input className={`${wasteInputCls} text-right tabular-nums`} inputMode="decimal" autoComplete="off" value={draft.amount} onChange={set("amount")} />
            </label>
            <label className={labelCls}>
              <span>ผู้รับกำจัด</span>
              <select className={wasteInputCls} value={draft.contractorId} onChange={set("contractorId")}>
                <option value="">ไม่ระบุ</option>
                {editContractors.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.active ? c.label : `${c.label} (ปิดใช้งาน)`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {contractors.length === 0 && <p className={hintCls}>ยังไม่มีรายชื่อผู้รับกำจัด (ผู้ดูแล ERP เพิ่มได้ที่หน้าตั้งค่ารายการขยะ)</p>}
          <label className={labelCls}>
            <span>หมายเหตุ</span>
            <textarea className={`${wasteInputCls} min-h-16`} maxLength={ENV_WASTE_LIMITS.note} value={draft.note} onChange={set("note")} />
          </label>
          <p className={hintCls}>ผู้ส่ง = บัญชีที่เข้าสู่ระบบ{editing !== "new" && editing.verifiedByName ? " · แก้ไขแล้วการยืนยันจะถูกยกเลิก" : ""}</p>
          {message && (
            <p role={message.ok ? "status" : "alert"} className={`text-xs ${message.ok ? "text-emerald-800 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
              {message.text}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${btnPrimary} px-4 py-2`} disabled={busy !== null} onClick={save}>
              <BusyIcon busy={busy === "save"} icon={Save} />
              บันทึก
            </button>
            <button
              type="button"
              className={`${btnOutline} py-2`}
              disabled={busy !== null}
              onClick={() => {
                setEditing(null);
                setDraft(null);
                setMessage(null);
              }}
            >
              <X aria-hidden="true" className="h-4 w-4" />
              ยกเลิก
            </button>
          </div>
        </fieldset>
      )}
    </div>
  );
}
