import { Suspense } from "react";
import Link from "next/link";
import { PencilLine } from "lucide-react";
import { ClinicAlert } from "@/components/kpi/clinic/FiscalYearBar";
import { toolbarButtonClass } from "@/components/kpi/overview/table-styles";
import { getEnvWasteData, type EnvWasteData } from "@/lib/dept/env-waste-dashboard";
import { ENV_ENTRY_PATH } from "@/lib/dept/env-types";
import type { DeptPeriod } from "@/lib/dept/period";
import { isErpConfigured } from "@/lib/erp/db";
import { DeptExcelButton } from "../DeptExcelButton";
import { periodLabel } from "../period";
import { EnvStaffSkeleton } from "./EnvStaffSection";
import { EnvWasteCharts, EnvWasteSummaryCards, EnvWasteTables } from "./EnvWastePanels";
import { EnvWasteStaffSection } from "./EnvWasteStaffSection";

/**
 * Waste section of /dept/env (phase 2, เจ้าหน้าที่รักษาความสะอาด). Public
 * aggregates; slip numbers, baht, site names and staff names render only
 * for an approved login (EnvWasteStaffSection, own Suspense). Data:
 * erp.env_daily_record (section waste) + erp.env_waste_disposal.
 */
export async function EnvWasteSection({ period, today }: { period: DeptPeriod; today: string }) {
  let data: EnvWasteData | null = null;
  let error: string | null = null;
  if (!isErpConfigured()) {
    error = "ยังไม่ได้ตั้งค่าฐานข้อมูล ERP จึงยังไม่มีข้อมูลขยะ";
  } else {
    try {
      data = await getEnvWasteData(period);
    } catch {
      error = "ไม่สามารถโหลดข้อมูลขยะได้ในขณะนี้ กรุณาลองใหม่ภายหลัง";
    }
  }
  const entryHref = `${ENV_ENTRY_PATH}?section=waste&m=${period.month ?? today.slice(0, 7)}`;

  return (
    <section aria-label="ขยะมูลฝอย" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <div>
          <h2 className="text-base font-semibold">ขยะมูลฝอย</h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            บันทึกโดยเจ้าหน้าที่รักษาความสะอาด · {periodLabel(period)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={entryHref} className={toolbarButtonClass}>
            <PencilLine aria-hidden="true" className="h-3.5 w-3.5" />
            บันทึกข้อมูลขยะ
          </Link>
          <DeptExcelButton
            url={`/api/dept/env/export/waste?fy=${period.fiscalYear}&m=${period.month ?? "all"}`}
            fallbackName="env-waste.xlsx"
            label="ดาวน์โหลด Excel ข้อมูลขยะของช่วงที่เลือก"
          />
        </div>
      </div>
      {error || !data ? (
        <ClinicAlert>{error ?? "ไม่มีข้อมูล"}</ClinicAlert>
      ) : (
        <>
          <EnvWasteSummaryCards v={data.view} />
          <EnvWasteCharts v={data.view} />
          <EnvWasteTables v={data.view} />
          <Suspense fallback={<EnvStaffSkeleton />}>
            <EnvWasteStaffSection period={period} view={data.view} />
          </Suspense>
        </>
      )}
    </section>
  );
}
