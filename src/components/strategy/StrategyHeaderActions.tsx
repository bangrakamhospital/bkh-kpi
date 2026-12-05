"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { Download, Upload } from "lucide-react";
import type { StrategySourceInfo } from "@/lib/kpi/strategy-import-types";
import { formatThaiDateTime } from "./import-client";
import { ImportDialog } from "./ImportDialog";

export interface StrategyHeaderSummary {
  /** Latest KPI fiscal year ("2570"), or null when no KPI year is loaded. */
  latestYear: string | null;
  /** Groups (strategies / goals) and KPIs of the latest year. */
  strategyCount: number;
  kpiCount: number;
  haCount: number;
  source: StrategySourceInfo;
}

const badgeClass =
  "inline-flex items-center whitespace-nowrap rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white ring-1 ring-white/25";

/**
 * Header badges of /strategy (computed from the dataset), the Excel download
 * link (everyone who sees this row) and, for admins only, the
 * "นำเข้าไฟล์อัปเดตข้อมูล" button. Admin = same rule as
 * HeaderAuth (session role "admin", access-code auditors excluded); the
 * API re-checks on every call.
 */
export function StrategyHeaderActions({ summary }: { summary: StrategyHeaderSummary }) {
  const { data: session } = useSession();
  const sessionUser = session?.user as { role?: unknown; provider?: unknown } | undefined;
  const isAuditor = sessionUser?.provider === "access-code";
  const isAdmin = !isAuditor && sessionUser?.role === "admin";
  const [open, setOpen] = useState(false);
  const { source } = summary;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {summary.latestYear ? (
          <>
            <span className={badgeClass}>ปีงบประมาณล่าสุด: {summary.latestYear}</span>
            <span className={badgeClass}>
              {summary.strategyCount} ยุทธศาสตร์ • {summary.kpiCount} KPI
            </span>
          </>
        ) : (
          <span className={badgeClass}>ยังไม่มีข้อมูล KPI ยุทธศาสตร์</span>
        )}
        <span className={badgeClass}>HA Part I–IV • {summary.haCount} ตัวชี้วัด</span>
        <a
          href="/api/kpi/strategy/export"
          download
          className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm font-semibold text-white ring-1 ring-white/25 hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <Download aria-hidden="true" className="h-4 w-4 shrink-0" />
          ดาวน์โหลด Excel
        </a>
        {isAdmin && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-brand-800 shadow-sm hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <Upload aria-hidden="true" className="h-4 w-4 shrink-0" />
            นำเข้าไฟล์อัปเดตข้อมูล
          </button>
        )}
      </div>
      {source.kind === "import" && (
        <p className="text-xs text-brand-100">
          ข้อมูลนำเข้าเมื่อ {formatThaiDateTime(source.createdAt) || "-"}
          {source.createdBy ? ` โดย ${source.createdBy}` : ""}
        </p>
      )}
      {isAdmin && <ImportDialog open={open} onClose={() => setOpen(false)} />}
    </div>
  );
}
