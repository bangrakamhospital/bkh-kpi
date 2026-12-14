"use client";

import { useEffect, useId, useState } from "react";
import type { DistrictKpiCode, DistrictKpiResult } from "@/lib/kpi/types";
import { DistrictCavityFreeTable } from "../DistrictCavityFreeTable";
import { DistrictCkd5Table } from "../DistrictCkd5Table";
import { DistrictDspmTable } from "../DistrictDspmTable";
import { DistrictScreeningTable } from "../DistrictScreeningTable";
import { DistrictStemiPanel } from "../DistrictStemiPanel";
import { mutedClass } from "../overview/table-styles";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ok"; data: Exclude<DistrictKpiResult, { kind: "mortality" }> };

const boxClass = "rounded-lg border border-zinc-200 p-3 dark:border-zinc-800";

function Section({ children }: { children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h3 id={id} className="text-sm font-semibold">
        รายตำบล / รายหมู่ (HDC ทั้งอำเภอ)
      </h3>
      {children}
    </section>
  );
}

/** Public district indicators: loaded from the district API when the popup opens. */
function RatioBreakdown({ code, fiscalYear }: { code: Exclude<DistrictKpiCode, "STEMI">; fiscalYear: number }) {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/kpi/district/screening?code=${encodeURIComponent(code)}&fy=${fiscalYear}`, {
      signal: ctrl.signal,
    })
      .then(async (res) => {
        const body: unknown = await res.json().catch(() => null);
        if (!res.ok || !body || typeof body !== "object") {
          const message =
            body && typeof body === "object" && "error" in body
              ? String((body as { error: unknown }).error)
              : "ไม่สามารถดึงข้อมูลรายตำบลได้";
          setState({ kind: "error", message });
          return;
        }
        setState({ kind: "ok", data: body as Exclude<DistrictKpiResult, { kind: "mortality" }> });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setState({ kind: "error", message: "ไม่สามารถดึงข้อมูลรายตำบลได้" });
      });
    return () => ctrl.abort();
  }, [code, fiscalYear]);

  if (state.kind === "loading") {
    return (
      <p className={`${boxClass} ${mutedClass}`} aria-busy="true">
        กำลังโหลดข้อมูลรายตำบล…
      </p>
    );
  }
  if (state.kind === "error") {
    return (
      <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
        {state.message}
      </p>
    );
  }
  const { data } = state;
  return (
    <>
      {data.kind === "ratio" ? (
        <DistrictScreeningTable result={data} />
      ) : data.kind === "dspm" ? (
        <DistrictDspmTable result={data} />
      ) : data.kind === "cavityFree" ? (
        <DistrictCavityFreeTable result={data} />
      ) : (
        <DistrictCkd5Table result={data} />
      )}
      <p className={mutedClass}>หมายเหตุ: {data.note}</p>
    </>
  );
}

/**
 * Tambon / village breakdown of one district HDC indicator, reusing the
 * tables of the old district page. Loaded only when the popup opens.
 * STEMI stays district-total only behind login (DistrictStemiPanel).
 */
export function DistrictBreakdown({ code, fiscalYear }: { code: DistrictKpiCode; fiscalYear: number }) {
  return (
    <Section>
      {code === "STEMI" ? (
        <DistrictStemiPanel fiscalYear={fiscalYear} />
      ) : (
        <RatioBreakdown code={code} fiscalYear={fiscalYear} />
      )}
    </Section>
  );
}
