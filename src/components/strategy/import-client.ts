/**
 * Client helpers for the strategy & HA import (ImportDialog,
 * StrategyHeaderActions): upload limits mirrored from the server
 * (src/lib/kpi/strategy-import/read.ts — the server re-checks), the
 * /api/kpi/strategy/* fetch wrapper and Thai date formatting.
 */

export const MAX_IMPORT_FILES = 5;
export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_TOTAL_BYTES = 15 * 1024 * 1024;
export const IMPORT_ACCEPT = ".xlsx,.csv";

const ALLOWED_EXT = /\.(xlsx|csv)$/i;

export function isAllowedImportFile(name: string): boolean {
  return ALLOWED_EXT.test(name);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const dateTimeFmt = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** "4 ธ.ค. 2569 14:05" (Bangkok), or the input when it is not a date. */
export function formatThaiDateTime(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${dateTimeFmt.format(d)} น.`;
}

function fallbackMessage(status: number): string {
  if (status === 0) return "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่";
  if (status === 401) return "กรุณาเข้าสู่ระบบใหม่";
  if (status === 403) return "เฉพาะผู้ดูแลระบบเท่านั้นที่นำเข้าข้อมูลได้";
  if (status === 409) return "ข้อมูลถูกเปลี่ยนโดยผู้อื่นระหว่างนี้ กรุณาตรวจสอบไฟล์อีกครั้ง";
  if (status === 413) return "ไฟล์มีขนาดใหญ่เกินกำหนด";
  if (status === 429) return "เรียกใช้งานถี่เกินไป กรุณาลองใหม่ภายหลัง";
  if (status === 503) return "ยังไม่ได้ตั้งค่าฐานข้อมูลสำหรับเก็บข้อมูลนำเข้า";
  return "ทำรายการไม่สำเร็จ กรุณาลองใหม่";
}

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: string; body: Partial<T> | null };

/** Calls /api/kpi/strategy/*; never throws except on abort. */
export async function strategyApi<T>(
  url: string,
  init: { method?: "GET" | "POST"; form?: FormData; json?: unknown; signal?: AbortSignal } = {},
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? "GET",
      cache: "no-store",
      signal: init.signal,
      headers: init.json !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init.form ?? (init.json !== undefined ? JSON.stringify(init.json) : undefined),
    });
  } catch (err) {
    if (init.signal?.aborted) throw err;
    return { ok: false, status: 0, error: fallbackMessage(0), body: null };
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null;
  if (res.ok && json) return { ok: true, status: res.status, data: json };
  const error = typeof json?.error === "string" && json.error ? json.error : fallbackMessage(res.status);
  return { ok: false, status: res.status, error, body: json };
}
