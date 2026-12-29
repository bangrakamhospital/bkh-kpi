"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";

function filenameFrom(header: string | null): string {
  const m = header?.match(/filename="([A-Za-z0-9._-]{1,100})"/);
  return m ? m[1] : "eye-clinic.xlsx";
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

/**
 * Downloads /dept/eye of the selected period as .xlsx. The server decides
 * the sheets from the session (counts for everyone, finance for a login,
 * per-person expenses for the department right), see
 * src/app/api/dept/eye/export/route.ts.
 */
export function EyeExcelButton({ fiscalYear, month }: { fiscalYear: number; month: string | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/dept/eye/export?fy=${fiscalYear}&m=${month ?? "all"}`, { cache: "no-store" });
      if (!res.ok) {
        setError(res.status === 429 ? "ดาวน์โหลดถี่เกินไป ลองใหม่ภายหลัง" : "ดาวน์โหลดไม่สำเร็จ");
        return;
      }
      saveBlob(await res.blob(), filenameFrom(res.headers.get("Content-Disposition")));
    } catch {
      setError("ดาวน์โหลดไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      {error && (
        <span role="alert" className="text-xs text-red-800 dark:text-red-300">
          {error}
        </span>
      )}
      <button
        type="button"
        onClick={() => void download()}
        disabled={busy}
        title="ดาวน์โหลด Excel ของช่วงที่เลือก"
        aria-label="ดาวน์โหลด Excel ของช่วงที่เลือก"
        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-zinc-300 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-brand-600 disabled:opacity-60 dark:border-zinc-700 dark:text-emerald-300 dark:hover:bg-brand-900/40"
      >
        {busy ? (
          <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Download aria-hidden="true" className="h-3.5 w-3.5" />
        )}
        Export Excel
      </button>
    </span>
  );
}
