"use client";

import { useState } from "react";
import { Save, SlidersHorizontal } from "lucide-react";
import { ErpClientError, erpFetch, parseNumberInput } from "@/components/erp/erp-client";
import { btnPrimary, BusyIcon, cardCls, inputCls } from "@/components/erp/ui";
import { normalRangeText } from "@/lib/dept/env-calc";
import type { EnvParam } from "@/lib/dept/env-types";

/** 16px on phones (iOS Safari zooms into inputs under 16px), 12px from sm up. */
const fieldCls = inputCls.replace("text-xs", "text-base sm:text-xs");

/** Normal ranges of the water-quality parameters (ERP admin only; the API re-checks). */
export function ParamRangeEditor({ params, onSaved }: { params: EnvParam[]; onSaved: (p: EnvParam) => void }) {
  return (
    <details className={cardCls}>
      <summary className="flex cursor-pointer items-center gap-1.5 text-sm font-semibold">
        <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
        ตั้งค่าช่วงค่าปกติ (ผู้ดูแล ERP)
      </summary>
      <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
        เว้นว่าง = ไม่กำหนดขอบด้านนั้น การเปลี่ยนช่วงมีผลกับการแสดง “นอกช่วงปกติ” ของข้อมูลทุกช่วงเวลา (ย้อนหลังด้วย) และบันทึกใน audit log
      </p>
      <ul className="mt-3 space-y-2">
        {params.map((p) => (
          <ParamRow key={`${p.code}-${p.version}`} param={p} onSaved={onSaved} />
        ))}
      </ul>
    </details>
  );
}

function ParamRow({ param, onSaved }: { param: EnvParam; onSaved: (p: EnvParam) => void }) {
  const [min, setMin] = useState(param.normalMin === null ? "" : String(param.normalMin));
  const [max, setMax] = useState(param.normalMax === null ? "" : String(param.normalMax));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const lo = min.trim() ? parseNumberInput(min) : null;
    const hi = max.trim() ? parseNumberInput(max) : null;
    if ((min.trim() && lo === null) || (max.trim() && hi === null)) {
      setError("ต้องเป็นตัวเลข");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await erpFetch<{ param: EnvParam }>(`/api/dept/env/params/${param.code}`, {
        method: "PATCH",
        body: { normalMin: lo, normalMax: hi, version: param.version },
      });
      onSaved(res.param);
    } catch (err) {
      setError(err instanceof ErpClientError ? err.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="grid grid-cols-[1fr_5rem_5rem_auto] items-center gap-2 text-xs">
      <span>
        {param.label}
        <span className="block text-zinc-600 dark:text-zinc-400">ปัจจุบัน {normalRangeText(param)}</span>
        {error && <span role="alert" className="block text-red-700 dark:text-red-300">{error}</span>}
      </span>
      <input className={fieldCls} inputMode="decimal" aria-label={`${param.label} ค่าต่ำสุด`} value={min} onChange={(e) => setMin(e.target.value)} />
      <input className={fieldCls} inputMode="decimal" aria-label={`${param.label} ค่าสูงสุด`} value={max} onChange={(e) => setMax(e.target.value)} />
      <button type="button" className={btnPrimary} disabled={busy} onClick={() => void save()}>
        <BusyIcon busy={busy} icon={Save} />
        บันทึก
      </button>
    </li>
  );
}
