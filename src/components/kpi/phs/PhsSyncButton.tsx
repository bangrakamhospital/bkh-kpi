"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Loader2, RefreshCw } from "lucide-react";
import { toolbarButtonClass } from "../overview/table-styles";

const RESULT_TEXT: Record<string, string> = {
  stored: "ดึงข้อมูลจังหวัดแล้ว มีข้อมูลใหม่",
  unchanged: "ดึงข้อมูลจังหวัดแล้ว ข้อมูลไม่เปลี่ยน",
  failed: "ดึงข้อมูลจังหวัดไม่สำเร็จ ใช้ข้อมูลชุดเดิม",
};

/**
 * Admin only (same rule as StrategyHeaderActions: session role "admin",
 * access-code auditors excluded; the API re-checks): pull the provincial
 * data now via POST /api/kpi/phs/sync.
 */
export function PhsSyncButton({ fiscalYear }: { fiscalYear: number }) {
  const { data: session } = useSession();
  const user = session?.user as { role?: unknown; provider?: unknown } | undefined;
  const isAdmin = user?.provider !== "access-code" && user?.role === "admin";
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  if (!isAdmin) return null;

  async function run() {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/kpi/phs/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fiscalYear }),
      });
      const body = (await res.json().catch(() => ({}))) as { status?: string; error?: string };
      setMessage(
        res.ok ? (RESULT_TEXT[body.status ?? ""] ?? "เสร็จแล้ว") : (body.error ?? "ดึงข้อมูลไม่สำเร็จ"),
      );
      if (res.ok) router.refresh();
    } catch {
      setMessage("ดึงข้อมูลไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" onClick={run} disabled={busy} className={toolbarButtonClass}>
        {busy ? (
          <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
        )}
        ดึงข้อมูลจังหวัดตอนนี้
      </button>
      <span role="status" aria-live="polite" className="text-xs text-zinc-700 dark:text-zinc-300">
        {message}
      </span>
    </span>
  );
}
