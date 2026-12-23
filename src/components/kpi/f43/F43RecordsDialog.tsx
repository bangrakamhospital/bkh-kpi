"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  Info,
  ListChecks,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  Wrench,
  X,
} from "lucide-react";
import { F43_EXPORT_LIMIT } from "@/lib/kpi/f43-range";
import type { F43RecordList, F43Severity } from "@/lib/kpi/f43-types";
import { formatNumber } from "../format";
import { mutedClass, tableClass, tdClass, theadClass, thClass, trClass } from "../overview/table-styles";

/**
 * Clickable error count of one /f43 check -> dialog with the HOSxP records
 * behind it (HN, date, VN/AN, unit, offending value) + Excel export.
 * Data come from /api/kpi/f43/records and /api/kpi/f43/export, which check
 * the session themselves (401 -> login link). Nothing is cached; the list
 * is fetched only when the dialog opens.
 */

export interface F43RecordsTarget {
  from: string;
  to: string;
  /** Unit code ("*" = all). */
  unit: string;
  /** File code (?file=). */
  file: string;
  /** Registry check id. */
  check: string;
  checkLabel: string;
  /** "HDC PERSON — ข้อมูลบุคคล" */
  fileTitle: string;
  rangeText: string;
  unitName: string;
}

const iconCls = "h-4 w-4 shrink-0";
const btnClass =
  "inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-surface px-3 py-1.5 text-xs font-medium hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:border-zinc-700 dark:hover:bg-brand-900/40";
const excelClass =
  "inline-flex items-center gap-1.5 rounded-lg bg-green-700 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-green-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 disabled:opacity-60 dark:bg-green-600 dark:hover:bg-green-500";

function queryOf(t: F43RecordsTarget): string {
  const qs = new URLSearchParams({ from: t.from, to: t.to, u: t.unit, file: t.file, check: t.check });
  return qs.toString();
}

/** "YYYY-MM-DD" -> "DD/MM/YYYY" (พ.ศ.). */
function shortDate(iso: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "–";
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${Number(iso.slice(0, 4)) + 543}`;
}

function filenameFrom(header: string | null): string {
  const m = header?.match(/filename="([A-Za-z0-9._-]{1,150})"/);
  return m ? m[1] : "f43-records.xlsx";
}

function saveBlob(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

const loginHref = () =>
  `/login?callbackUrl=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`;

/** The count itself: a button when failed > 0, plain text otherwise. */
export function F43RecordsButton({
  target,
  failed,
  severity,
  className = "",
}: {
  target: F43RecordsTarget;
  failed: number;
  severity: F43Severity;
  className?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const titleId = `f43-rec-${target.file}-${target.check}`;

  if (failed <= 0) return <span className={className}>{formatNumber(failed)}</span>;

  const tone =
    severity === "error"
      ? "border-red-300 bg-red-50 text-red-700 hover:bg-red-600 hover:text-white dark:border-red-800 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-500 dark:hover:text-white"
      : "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-600 hover:text-white dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-500 dark:hover:text-white";

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          if (!dialogRef.current?.open) dialogRef.current?.showModal();
        }}
        title={`ดูรายการ HN ที่ผิด (${formatNumber(failed)} รายการ)`}
        aria-label={`ดูรายการ HN ที่ผิด (${formatNumber(failed)} รายการ): ${target.checkLabel}`}
        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${tone} ${className}`}
      >
        <span className="tabular-nums">{formatNumber(failed)}</span>
        <span className="inline-flex items-center gap-1 font-medium">
          <ListChecks aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          ดู HN
        </span>
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-surface p-0 text-left text-foreground backdrop:bg-black/50 backdrop:backdrop-blur-sm open:flex sm:m-auto sm:h-[85vh] sm:w-full sm:max-w-5xl sm:rounded-xl"
      >
        {open && (
          <RecordsContent
            target={target}
            failed={failed}
            titleId={titleId}
            onClose={() => dialogRef.current?.close()}
          />
        )}
      </dialog>
    </>
  );
}

function RecordsContent(props: { target: F43RecordsTarget; failed: number; titleId: string; onClose: () => void }) {
  // Remount on retry (fetch stays inside an effect).
  const [attempt, setAttempt] = useState(0);
  return <RecordsBody key={attempt} {...props} onRetry={() => setAttempt((n) => n + 1)} />;
}

type LoadState =
  | { kind: "loading" }
  | { kind: "unauthorized" }
  | { kind: "error"; message: string }
  | { kind: "ok"; data: F43RecordList };

function RecordsBody({
  target,
  failed,
  titleId,
  onClose,
  onRetry,
}: {
  target: F43RecordsTarget;
  failed: number;
  titleId: string;
  onClose: () => void;
  onRetry: () => void;
}) {
  const query = queryOf(target);
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/kpi/f43/records?${query}`, { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => {
        if (res.status === 401) return setState({ kind: "unauthorized" });
        const body: unknown = await res.json().catch(() => null);
        if (!res.ok) {
          const msg =
            body && typeof body === "object" && "error" in body
              ? String((body as { error: unknown }).error)
              : "ไม่สามารถดึงรายการได้ กรุณาลองใหม่";
          return setState({ kind: "error", message: msg });
        }
        setState({ kind: "ok", data: body as F43RecordList });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setState({ kind: "error", message: "ไม่สามารถดึงรายการได้ กรุณาลองใหม่" });
      });
    return () => ctrl.abort();
  }, [query]);

  async function downloadExport() {
    setExporting(true);
    setExportError(null);
    try {
      const res = await fetch(`/api/kpi/f43/export?${query}`, { cache: "no-store" });
      if (res.status === 401) {
        setState({ kind: "unauthorized" });
        return;
      }
      if (!res.ok) {
        setExportError("ไม่สามารถดาวน์โหลดไฟล์ได้");
        return;
      }
      saveBlob(await res.blob(), filenameFrom(res.headers.get("Content-Disposition")));
    } catch {
      setExportError("ไม่สามารถดาวน์โหลดไฟล์ได้");
    } finally {
      setExporting(false);
    }
  }

  const data = state.kind === "ok" ? state.data : null;
  const q = search.trim().toLowerCase();
  const rows = data
    ? data.rows.filter(
        (r) => !q || [r.hn, r.ref, r.item, r.value, r.unit].some((v) => v?.toLowerCase().includes(q)),
      )
    : [];
  const c = data?.columns;

  let body: React.ReactNode;
  if (state.kind === "loading") {
    body = (
      <div role="status" className="animate-pulse space-y-2 p-4">
        <span className="sr-only">กำลังโหลดรายการ...</span>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-8 rounded-lg bg-brand-100 dark:bg-brand-900/40" />
        ))}
      </div>
    );
  } else if (state.kind === "unauthorized") {
    body = (
      <div className="flex flex-col items-center gap-3 p-6 text-center">
        <Lock aria-hidden="true" className="h-8 w-8 text-zinc-500" />
        <p className="max-w-sm text-sm">รายการนี้มี HN ของผู้ป่วย ต้องเข้าสู่ระบบก่อน (หรือการเข้าสู่ระบบหมดอายุ)</p>
        <Link
          href={loginHref()}
          className="rounded-full bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800"
        >
          เข้าสู่ระบบ
        </Link>
      </div>
    );
  } else if (state.kind === "error") {
    body = (
      <div role="alert" className="flex flex-col items-center gap-3 p-6 text-center">
        <AlertTriangle aria-hidden="true" className="h-8 w-8 text-amber-700 dark:text-amber-300" />
        <p className="text-sm font-semibold text-red-800 dark:text-red-300">{state.message}</p>
        <button type="button" onClick={onRetry} className={btnClass}>
          <RotateCcw aria-hidden="true" className={iconCls} />
          ลองใหม่
        </button>
      </div>
    );
  } else if (rows.length === 0 || !c) {
    body = (
      <p className="p-6 text-center text-sm text-zinc-700 dark:text-zinc-300">
        {state.data.total === 0 ? "ไม่พบรายการที่ผิดแล้ว (อาจแก้ไขไปแล้ว)" : "ไม่พบรายการที่ค้นหา"}
      </p>
    );
  } else {
    body = (
      <table className={`${tableClass} min-w-[40rem]`}>
        <thead className={`sticky top-0 z-10 ${theadClass}`}>
          <tr>
            <th scope="col" className={thClass}>ลำดับ</th>
            {c.hn && <th scope="col" className={thClass}>HN</th>}
            {c.date && <th scope="col" className={thClass}>{c.date}</th>}
            {c.ref && <th scope="col" className={thClass}>{c.ref}</th>}
            {c.unit && <th scope="col" className={thClass}>หน่วยบริการ</th>}
            {c.item && <th scope="col" className={thClass}>{c.item}</th>}
            {c.value && <th scope="col" className={thClass}>{c.value}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={`${trClass} odd:bg-surface even:bg-zinc-50 dark:even:bg-zinc-900/60`}>
              <td className={`${tdClass} tabular-nums ${mutedClass}`}>{formatNumber(i + 1)}</td>
              {c.hn && <td className={`${tdClass} font-mono`}>{r.hn ?? "–"}</td>}
              {c.date && <td className={`${tdClass} tabular-nums`}>{shortDate(r.date)}</td>}
              {c.ref && <td className={`${tdClass} font-mono`}>{r.ref ?? "–"}</td>}
              {c.unit && <td className={tdClass}>{r.unit ?? "–"}</td>}
              {c.item && <td className={tdClass}>{r.item ?? "–"}</td>}
              {c.value && (
                <td className={`${tdClass} font-mono text-red-700 dark:text-red-300`}>{r.value ?? "(ว่าง)"}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  return (
    <div className="flex min-h-0 w-full flex-col">
      <header className="flex items-start gap-3 bg-linear-to-r from-brand-700 to-brand-900 p-3 text-white">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/20">
          <ListChecks aria-hidden="true" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-base font-bold leading-6">
            {target.checkLabel}
          </h2>
          <p className="text-sm text-white/90">
            {target.fileTitle} · {target.rangeText} · {target.unitName}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิด"
          title="ปิด"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 hover:bg-white/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </header>

      {data && (
        <div className="space-y-1 border-b border-zinc-200 bg-brand-50/60 px-3 py-2 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-brand-950/30 dark:text-zinc-300">
          <p className="flex items-start gap-1.5">
            <Wrench aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              <span className="font-semibold">วิธีแก้ใน HOSxP:</span> {data.check.fix} แล้วส่งออก 43 แฟ้มใหม่
            </span>
          </p>
          <p className="flex items-start gap-1.5">
            <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>ตรวจอะไร: {data.check.what}</span>
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 p-3 dark:border-zinc-800">
        <div className="relative min-w-40 flex-1">
          <label className="sr-only" htmlFor={`${titleId}-search`}>
            ค้นหา HN / VN / รหัส
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
          />
          <input
            id={`${titleId}-search`}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหา HN / VN / รหัส"
            className="w-full rounded-lg border border-zinc-300 bg-surface py-1.5 pl-8 pr-3 text-xs focus-visible:outline-2 focus-visible:outline-brand-600 dark:border-zinc-700"
          />
        </div>
        <span className="inline-flex flex-col items-end gap-1">
          <button
            type="button"
            onClick={() => void downloadExport()}
            disabled={exporting || state.kind !== "ok" || state.data.total === 0}
            className={excelClass}
          >
            <FileSpreadsheet aria-hidden="true" className={iconCls} />
            ส่งออก Excel
            {exporting ? (
              <Loader2 aria-hidden="true" className={`${iconCls} animate-spin`} />
            ) : (
              <Download aria-hidden="true" className={iconCls} />
            )}
          </button>
          {exportError && (
            <span role="alert" className="text-xs text-red-800 dark:text-red-300">
              {exportError}
            </span>
          )}
        </span>
      </div>

      {data && data.truncated && (
        <p
          role="status"
          className="flex items-center gap-2 border-b border-amber-300 bg-amber-100 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
        >
          <Info aria-hidden="true" className={iconCls} />
          แสดง {formatNumber(data.rows.length)} รายการแรกจาก {formatNumber(data.total)} รายการ — กด &quot;ส่งออก Excel&quot;
          เพื่อดูเพิ่ม (สูงสุด {formatNumber(F43_EXPORT_LIMIT)} รายการ)
        </p>
      )}
      {data && data.total !== failed && (
        <p className="border-b border-zinc-200 px-3 py-2 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
          พบ {formatNumber(data.total)} รายการ (หน้าหลักแสดง {formatNumber(failed)} รายการ — ตัวเลขหน้าหลักปรับปรุงทุกไม่กี่นาที
          รายการนี้เป็นข้อมูลล่าสุด)
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-auto">{body}</div>

      {data && (
        <footer className="border-t border-zinc-200 px-3 py-2 text-xs text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
          แสดง {formatNumber(rows.length)} จาก {formatNumber(data.total)} รายการ · มี HN ของผู้ป่วย ใช้เพื่อแก้ไขข้อมูลเท่านั้น
          ระบบบันทึกการเข้าดู
        </footer>
      )}
    </div>
  );
}
