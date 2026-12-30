"use client";

import { useState } from "react";
import { Pencil, Plus, Save, X } from "lucide-react";
import { ErpClientError, erpFetch, parseNumberInput, useErpGet } from "@/components/erp/erp-client";
import { btnOutline, btnPrimary, BusyIcon, cardCls, ErrorCard, labelCls, LoadingCard } from "@/components/erp/ui";
import { formatNumber } from "@/components/kpi/format";
import {
  ENV_WASTE_LIMITS,
  SITE_TYPES,
  SITE_TYPE_LABELS,
  WASTE_ITEM_KINDS,
  WASTE_ITEM_KIND_LABELS,
  WASTE_UNITS,
  WASTE_UNIT_LABELS,
  type EnvWasteItemsResponse,
  type SiteType,
  type WasteItem,
  type WasteItemKind,
  type WasteUnit,
} from "@/lib/dept/env-waste-types";
import { wasteInputCls } from "./EnvWasteForms";

/**
 * Settings of the waste section: hospital units, hazardous items,
 * external sites (Tuesday round) and disposal contractors
 * (erp.env_waste_item). Site / contractor names are entered here, on the
 * server, never in the source code. Edit: web-app admin / erp_admin
 * (enforced by /api/dept/env/items); others see the lists read-only.
 * Items are never deleted (old records keep their keys): deactivate.
 */

const hintCls = "text-xs text-zinc-600 dark:text-zinc-400";
const errorText = (err: unknown) => (err instanceof ErpClientError ? err.message : "บันทึกไม่สำเร็จ กรุณาลองใหม่");

const KIND_NOTES: Record<WasteItemKind, string> = {
  unit: "หน่วยงานในแบบฟอร์มขยะติดเชื้อ · “ชั่งแยก” = กรอก เนื้อ / เข็ม / แก้ว (กำหนดตอนสร้าง แก้ภายหลังไม่ได้)",
  hazard: "รายการในแบบฟอร์มขยะอันตราย · หน่วยกำหนดตอนสร้าง แก้ภายหลังไม่ได้",
  site: "รพ.สต. คลินิก ร้านขายยา เทศบาล ที่เก็บขยะติดเชื้อทุกวันอังคาร",
  contractor: "บริษัท/หน่วยงานที่รับขยะติดเชื้อไปกำจัด (ใช้ในทะเบียนส่งกำจัด)",
};

interface Draft {
  label: string;
  unit: WasteUnit;
  split: boolean;
  siteType: SiteType;
  valueMax: string;
  sortOrder: string;
  active: boolean;
}

const emptyDraft = (): Draft => ({ label: "", unit: "kg", split: false, siteType: "pcu", valueMax: "10000", sortOrder: "0", active: true });

function describe(i: WasteItem): string {
  const parts: string[] = [WASTE_UNIT_LABELS[i.unit]];
  if (i.kind === "unit") parts.push(i.split ? "ชั่งแยก เนื้อ/เข็ม/แก้ว" : "ชั่งรวม");
  if (i.siteType) parts.push(SITE_TYPE_LABELS[i.siteType]);
  return parts.join(" · ");
}

function KindSection({
  kind,
  items,
  admin,
  onSaved,
}: {
  kind: WasteItemKind;
  items: WasteItem[];
  admin: boolean;
  onSaved: (item: WasteItem) => void;
}) {
  const [editing, setEditing] = useState<WasteItem | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const list = items.filter((i) => i.kind === kind);

  function open(i: WasteItem | "new") {
    setMessage(null);
    setEditing(i);
    setDraft(
      i === "new"
        ? { ...emptyDraft(), sortOrder: String((list.at(-1)?.sortOrder ?? 0) + 10) }
        : {
            label: i.label,
            unit: i.unit,
            split: i.split,
            siteType: i.siteType ?? "pcu",
            valueMax: String(i.valueMax),
            sortOrder: String(i.sortOrder),
            active: i.active,
          },
    );
  }

  async function save() {
    if (!editing) return;
    const valueMax = parseNumberInput(draft.valueMax);
    const sortOrder = parseNumberInput(draft.sortOrder);
    if (!draft.label.trim()) return setMessage({ ok: false, text: "กรุณากรอกชื่อรายการ" });
    if (valueMax === null || valueMax <= 0) return setMessage({ ok: false, text: "ค่าสูงสุดต้องมากกว่า 0" });
    if (sortOrder === null || !Number.isInteger(sortOrder) || sortOrder < 0) return setMessage({ ok: false, text: "ลำดับต้องเป็นจำนวนเต็มไม่ติดลบ" });
    setBusy(true);
    setMessage(null);
    try {
      const siteType = kind === "site" ? draft.siteType : null;
      const res =
        editing === "new"
          ? await erpFetch<{ item: WasteItem }>("/api/dept/env/items", {
              method: "POST",
              body: {
                kind,
                label: draft.label.trim(),
                unit: kind === "hazard" ? draft.unit : "kg",
                split: kind === "unit" ? draft.split : false,
                siteType,
                valueMax,
                sortOrder,
              },
            })
          : await erpFetch<{ item: WasteItem }>(`/api/dept/env/items/${editing.id}`, {
              method: "PATCH",
              body: { label: draft.label.trim(), siteType, valueMax, sortOrder, active: draft.active, version: editing.version },
            });
      onSaved(res.item);
      setEditing(null);
      setMessage({ ok: true, text: "บันทึกแล้ว" });
    } catch (err) {
      setMessage({ ok: false, text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label={WASTE_ITEM_KIND_LABELS[kind]} className={`${cardCls} space-y-3`}>
      <div>
        <h2 className="text-base font-semibold">{WASTE_ITEM_KIND_LABELS[kind]}</h2>
        <p className={hintCls}>{KIND_NOTES[kind]}</p>
      </div>
      {list.length === 0 ? (
        <p className={hintCls}>ยังไม่มีรายการ</p>
      ) : (
        <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {list.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-2 text-xs">
              <span className={i.active ? "" : "text-zinc-500 line-through dark:text-zinc-500"}>
                <span className="font-medium">{i.label}</span>
                <span className="block text-zinc-600 dark:text-zinc-400">
                  {describe(i)} · สูงสุด {formatNumber(i.valueMax)} · ลำดับ {i.sortOrder}
                  {!i.active && " · ปิดใช้งาน"}
                </span>
              </span>
              {admin && (
                <button type="button" className={`${btnOutline} py-2`} disabled={busy} onClick={() => open(i)}>
                  <Pencil aria-hidden="true" className="h-4 w-4" />
                  แก้ไข
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {message && !editing && (
        <p role={message.ok ? "status" : "alert"} className={`text-xs ${message.ok ? "text-emerald-800 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
          {message.text}
        </p>
      )}
      {admin && !editing && (
        <button type="button" className={`${btnPrimary} py-2`} onClick={() => open("new")}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          เพิ่มรายการ
        </button>
      )}
      {admin && editing && (
        <fieldset className="space-y-2 rounded-lg border border-brand-300 p-3 dark:border-brand-800">
          <legend className="px-1 text-sm font-semibold">{editing === "new" ? "เพิ่มรายการ" : `แก้ไข ${editing.label}`}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={`${labelCls} sm:col-span-2`}>
              <span>ชื่อรายการ</span>
              <input
                className={wasteInputCls}
                maxLength={ENV_WASTE_LIMITS.itemLabel}
                value={draft.label}
                onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
              />
            </label>
            {kind === "hazard" && (
              <label className={labelCls}>
                <span>หน่วย</span>
                <select
                  className={wasteInputCls}
                  value={draft.unit}
                  disabled={editing !== "new"}
                  onChange={(e) => setDraft((d) => ({ ...d, unit: e.target.value as WasteUnit }))}
                >
                  {WASTE_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {WASTE_UNIT_LABELS[u]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {kind === "unit" && (
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={draft.split}
                  disabled={editing !== "new"}
                  onChange={(e) => setDraft((d) => ({ ...d, split: e.target.checked }))}
                />
                ชั่งแยก เนื้อ / เข็ม / แก้ว
              </label>
            )}
            {kind === "site" && (
              <label className={labelCls}>
                <span>ประเภท</span>
                <select
                  className={wasteInputCls}
                  value={draft.siteType}
                  onChange={(e) => setDraft((d) => ({ ...d, siteType: e.target.value as SiteType }))}
                >
                  {SITE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {SITE_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className={labelCls}>
              <span>ค่าสูงสุดที่กรอกได้ (กันพิมพ์ผิด)</span>
              <input
                className={`${wasteInputCls} text-right tabular-nums`}
                inputMode="decimal"
                value={draft.valueMax}
                onChange={(e) => setDraft((d) => ({ ...d, valueMax: e.target.value }))}
              />
            </label>
            <label className={labelCls}>
              <span>ลำดับการแสดง</span>
              <input
                className={`${wasteInputCls} text-right tabular-nums`}
                inputMode="numeric"
                value={draft.sortOrder}
                onChange={(e) => setDraft((d) => ({ ...d, sortOrder: e.target.value }))}
              />
            </label>
            {editing !== "new" && (
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={draft.active}
                  onChange={(e) => setDraft((d) => ({ ...d, active: e.target.checked }))}
                />
                ใช้งาน (เอาออกจากแบบฟอร์ม = ยกเลิกเครื่องหมาย ข้อมูลเดิมยังอยู่)
              </label>
            )}
          </div>
          {message && (
            <p role={message.ok ? "status" : "alert"} className={`text-xs ${message.ok ? "text-emerald-800 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
              {message.text}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${btnPrimary} px-4 py-2`} disabled={busy} onClick={() => void save()}>
              <BusyIcon busy={busy} icon={Save} />
              บันทึก
            </button>
            <button type="button" className={`${btnOutline} py-2`} disabled={busy} onClick={() => setEditing(null)}>
              <X aria-hidden="true" className="h-4 w-4" />
              ยกเลิก
            </button>
          </div>
        </fieldset>
      )}
    </section>
  );
}

export function EnvWasteSettings() {
  const { data, loading, error, reload, setData } = useErpGet<EnvWasteItemsResponse>("/api/dept/env/items");
  if (loading) return <LoadingCard label="กำลังโหลดรายการ..." />;
  if (error || !data) return error ? <ErrorCard error={error} onRetry={reload} /> : null;
  const onSaved = (item: WasteItem) => {
    const exists = data.items.some((i) => i.id === item.id);
    const items = exists ? data.items.map((i) => (i.id === item.id ? item : i)) : [...data.items, item];
    items.sort((a, b) => a.kind.localeCompare(b.kind) || a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, "th"));
    setData({ ...data, items });
  };
  return (
    <div className="space-y-4">
      {!data.admin && (
        <p className={`${cardCls} text-xs text-zinc-600 dark:text-zinc-400`}>
          ดูได้อย่างเดียว: แก้ไขรายการได้เฉพาะผู้ดูแล ERP
        </p>
      )}
      {(["site", "contractor", "unit", "hazard"] as const satisfies readonly (typeof WASTE_ITEM_KINDS)[number][]).map((k) => (
        <KindSection key={k} kind={k} items={data.items} admin={data.admin} onSaved={onSaved} />
      ))}
    </div>
  );
}
