"use client";

import { useState } from "react";
import { ErpClientError, erpFetch, newIdempotencyKey } from "@/components/erp/erp-client";
import type { EnvFormData, EnvFormKey, EnvRecordWithNames, EnvSection } from "@/lib/dept/env-types";

export type RecordChange =
  | { type: "saved"; record: EnvRecordWithNames }
  | { type: "deleted"; id: number };

const errorText = (err: unknown) =>
  err instanceof ErpClientError ? err.message : "บันทึกไม่สำเร็จ กรุณาลองใหม่";

/**
 * Save / delete / verify of one form of one day. Create sends one
 * idempotencyKey per submission (kept across retries of the same
 * submission, renewed after success); edit / delete / verify send the
 * version read (409 when someone else changed it: reload).
 */
export function useEnvRecord<F extends EnvFormKey>({
  section,
  form,
  day,
  record,
  onChange,
}: {
  section: EnvSection;
  form: F;
  day: string;
  record: EnvRecordWithNames | undefined;
  onChange: (c: RecordChange) => void;
}) {
  const [busy, setBusy] = useState<"save" | "delete" | "verify" | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [createKey, setCreateKey] = useState(() => newIdempotencyKey());

  async function run(kind: "save" | "delete" | "verify", fn: () => Promise<void>, okText: string) {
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

  const save = (data: EnvFormData[F]) =>
    run(
      "save",
      async () => {
        if (record) {
          const res = await erpFetch<{ record: EnvRecordWithNames }>(`/api/dept/env/records/${record.id}`, {
            method: "PATCH",
            body: { data, version: record.version },
          });
          onChange({ type: "saved", record: res.record });
        } else {
          const res = await erpFetch<{ record: EnvRecordWithNames }>("/api/dept/env/records", {
            method: "POST",
            body: { section, form, day, data, idempotencyKey: createKey },
          });
          setCreateKey(newIdempotencyKey());
          onChange({ type: "saved", record: res.record });
        }
      },
      "บันทึกแล้ว",
    );

  const remove = () => {
    if (!record) return;
    if (!window.confirm("ลบข้อมูลแบบฟอร์มนี้ของวันนี้? (ประวัติยังเก็บไว้ในระบบ)")) return;
    void run(
      "delete",
      async () => {
        await erpFetch(`/api/dept/env/records/${record.id}`, { method: "DELETE", body: { version: record.version } });
        onChange({ type: "deleted", id: record.id });
      },
      "ลบแล้ว",
    );
  };

  const verify = () => {
    if (!record) return;
    void run(
      "verify",
      async () => {
        const res = await erpFetch<{ record: EnvRecordWithNames }>(`/api/dept/env/records/${record.id}/verify`, {
          method: "POST",
          body: { version: record.version },
        });
        onChange({ type: "saved", record: res.record });
      },
      "ยืนยันแล้ว",
    );
  };

  return { busy, message, setMessage, save, remove, verify };
}
