"use client";

import type { DistrictKpiCode } from "@/lib/kpi/types";
import { DistrictBreakdown } from "./DistrictBreakdown";
import { PhsTable, type PhsTableProps } from "./PhsTable";

/**
 * PHS-KPI table of /district: PhsTable with the district wording, and the
 * popup of a mapped KPI shows the tambon / village breakdown of its HDC
 * indicator (loaded on open).
 */
export function DistrictPhsTable({
  detailCodes,
  ...props
}: Omit<PhsTableProps, "view" | "renderDetail" | "villageLinks"> & {
  /** PHS-KPI id -> district HDC indicator of the breakdown. */
  detailCodes: Record<string, DistrictKpiCode>;
}) {
  return (
    <PhsTable
      {...props}
      view="district"
      renderDetail={(row) => {
        const code = detailCodes[row.id];
        return code ? <DistrictBreakdown code={code} fiscalYear={props.fiscalYear} /> : null;
      }}
    />
  );
}
