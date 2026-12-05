import "server-only";

import { revalidateTag } from "next/cache";

import { adminError } from "@/lib/auth/admin-gate";
import { isErpConfigured } from "@/lib/erp/db";
import { errorCode, STRATEGY_CACHE_TAG } from "@/lib/kpi/strategy";
import { formatYears } from "@/lib/kpi/strategy-import";
import type {
  ImportPreview,
  StrategySourceInfo,
  StrategyVersionInfo,
} from "@/lib/kpi/strategy-import-types";
import { StrategyVersionConflictError } from "@/lib/kpi/strategy-store";

/**
 * Shared bits of the /api/kpi/strategy/* route handlers: Thai messages,
 * the "ERP configured" check, error mapping (codes only in logs), cache
 * invalidation, the Thai note of an import and download headers.
 */

export const STRATEGY_MESSAGES = {
  notConfigured: "ยังไม่ได้ตั้งค่าฐานข้อมูลสำหรับบันทึกข้อมูลนำเข้า",
  dbUnavailable: "ฐานข้อมูลสำหรับบันทึกข้อมูลนำเข้าไม่พร้อมใช้งาน กรุณาลองใหม่ภายหลัง",
  conflict: "ข้อมูลถูกเปลี่ยนโดยผู้ดูแลระบบคนอื่นระหว่างนี้ กรุณาตรวจสอบตัวอย่างอีกครั้งก่อนบันทึก",
  parseFailed: "อ่านไฟล์ไม่สำเร็จ กรุณาตรวจสอบว่าเป็นไฟล์ Excel (.xlsx) หรือ CSV ที่ถูกต้อง",
  cannotCommit: "ยังบันทึกไม่ได้: ไม่พบข้อมูลที่ใช้ได้ หรือมีข้อผิดพลาดในไฟล์ กรุณาแก้ไขตามรายการแล้วลองใหม่",
  notMultipart: "กรุณาส่งไฟล์แบบ multipart/form-data",
  lengthRequired: "ไม่ทราบขนาดข้อมูลที่ส่งมา",
  tooLarge: "ไฟล์รวมกันมีขนาดใหญ่เกินกำหนด",
  noFiles: "กรุณาเลือกไฟล์อย่างน้อย 1 ไฟล์",
  tooManyFiles: (max: number) => `เลือกไฟล์ได้ไม่เกิน ${max} ไฟล์ต่อครั้ง`,
  fileTooLarge: (name: string, maxMb: number) => `ไฟล์ ${name} มีขนาดเกิน ${maxMb} MB`,
  emptyFile: (name: string) => `ไฟล์ ${name} ว่างเปล่า`,
  badAction: "คำสั่งไม่ถูกต้อง (ต้องเป็น preview หรือ commit)",
  badBody: "ข้อมูลที่ส่งมาไม่ถูกต้อง",
  versionNotFound: "ไม่พบเวอร์ชันที่ต้องการกู้คืน",
  fileNotFound: "ไม่พบไฟล์ต้นฉบับที่ต้องการ",
  exportFailed: "สร้างไฟล์ Excel ไม่สำเร็จ กรุณาลองใหม่ภายหลัง",
} as const;

/** 503 Response when the ERP database is not configured, else null. */
export function strategyNotConfigured(): Response | null {
  return isErpConfigured() ? null : adminError(503, STRATEGY_MESSAGES.notConfigured);
}

/** Map a store / database error to a response; logs the code only. */
export function strategyStoreFailure(route: string, err: unknown): Response {
  if (err instanceof StrategyVersionConflictError) {
    return adminError(409, STRATEGY_MESSAGES.conflict);
  }
  console.error(`[${route}] database error (${errorCode(err)})`);
  return adminError(503, STRATEGY_MESSAGES.dbUnavailable);
}

/**
 * Expire the page cache now (route handlers cannot use updateTag;
 * `{ expire: 0 }` = the next visitor gets a blocking fresh read instead
 * of stale-while-revalidate), so everyone sees the new version at once.
 */
export function invalidateStrategyCache(): void {
  revalidateTag(STRATEGY_CACHE_TAG, { expire: 0 });
}

/** Where the page data comes from, from the version list (active = newest). */
export function sourceFromVersions(versions: StrategyVersionInfo[]): StrategySourceInfo {
  const active = versions.find((v) => v.active);
  if (!active) return { kind: "static" };
  return {
    kind: "import",
    versionId: active.id,
    createdAt: active.createdAt,
    createdBy: active.createdBy,
  };
}

const ROMAN = ["I", "II", "III", "IV", "V", "VI"];

function fmt(n: number): string {
  return n.toLocaleString("th-TH");
}

/**
 * Short Thai summary of what an import replaced, e.g.
 * "KPI ปี 2570 (40 ข้อ), HA Part I–IV ปี 2566–2570 (388 รายการ)".
 */
export function buildImportNote(preview: ImportPreview): string {
  const parts: string[] = [];
  const kpi = preview.blocks
    .filter((b) => b.block === "kpi" && b.year !== undefined)
    .sort((a, b) => Number(a.year) - Number(b.year));
  for (const b of kpi) parts.push(`KPI ปี ${b.year} (${fmt(b.newCount)} ข้อ)`);
  const ha = preview.blocks
    .filter((b) => b.block === "haPart" && b.partIdx !== undefined)
    .sort((a, b) => (a.partIdx ?? 0) - (b.partIdx ?? 0));
  if (ha.length > 0) {
    // Contiguous parts as a range (I–IV), others listed (I, III).
    const groups: number[][] = [];
    for (const b of ha) {
      const idx = b.partIdx ?? 0;
      const last = groups.at(-1);
      if (last && last[last.length - 1] === idx - 1) last.push(idx);
      else if (!last || last[last.length - 1] !== idx) groups.push([idx]);
    }
    const label = groups
      .map((g) => {
        const first = ROMAN[g[0]] ?? String(g[0] + 1);
        const end = ROMAN[g[g.length - 1]] ?? String(g[g.length - 1] + 1);
        return g.length === 1 ? first : `${first}–${end}`;
      })
      .join(", ");
    const years = [...new Set(ha.flatMap((b) => b.years ?? []))].sort(
      (a, b) => Number(a) - Number(b),
    );
    const yearText = years.length > 0 ? ` ปี ${formatYears(years)}` : "";
    const total = ha.reduce((sum, b) => sum + b.newCount, 0);
    parts.push(`HA Part ${label}${yearText} (${fmt(total)} รายการ)`);
  }
  return parts.join(", ") || "นำเข้าข้อมูล";
}

// ------------------------------------------------------------- downloads

export const XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Content type of a stored original file, from its extension (.xlsx / .csv). */
export function contentTypeOf(fileName: string): string {
  const ext = fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase();
  if (ext === "xlsx") return XLSX_CONTENT_TYPE;
  if (ext === "csv") return "text/csv";
  return "application/octet-stream";
}

/** RFC 5987 ext-value characters: encodeURIComponent minus ' ( ) * as well. */
function rfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * `attachment` Content-Disposition with an ASCII fallback `filename` and the
 * real (Thai) name as RFC 5987 `filename*`. Control characters, quotes and
 * path separators are removed; percent-encoding keeps the header safe
 * from injection whatever the stored name is.
 */
export function attachmentDisposition(fileName: string, asciiFallback: string): string {
  const name = fileName.replace(/[\u0000-\u001f\u007f"\\/]+/g, " ").trim() || asciiFallback;
  const fallback = asciiFallback.replace(/[^A-Za-z0-9._-]+/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${rfc5987(name)}`;
}

/** Headers of a private file download (never cached, never sniffed). */
export function downloadHeaders(
  fileName: string,
  asciiFallback: string,
  contentType: string,
  size: number,
): Record<string, string> {
  return {
    "Content-Type": contentType,
    "Content-Disposition": attachmentDisposition(fileName, asciiFallback),
    "Content-Length": String(size),
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
}

/** Today in Bangkok as a Buddhist-era date, e.g. "2569-12-05". */
export function bangkokDateBE(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${Number(get("year")) + 543}-${get("month")}-${get("day")}`;
}
