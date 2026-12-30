import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { PencilLine } from "lucide-react";
import { ClinicAlert, FiscalYearError } from "@/components/kpi/clinic/FiscalYearBar";
import { toolbarButtonClass } from "@/components/kpi/overview/table-styles";
import { getEnvWaterData, type EnvWaterData } from "@/lib/dept/env-dashboard";
import { ENV_ENTRY_PATH, ENV_MIN_FISCAL_YEAR, ENV_PATH } from "@/lib/dept/env-types";
import { resolveDeptPeriod } from "@/lib/dept/period";
import { isErpConfigured } from "@/lib/erp/db";
import { fiscalYearOf, todayIsoDate } from "@/lib/kpi/fiscal-year";
import { DeptExcelButton } from "../DeptExcelButton";
import { DeptPeriodBar } from "../DeptPeriodBar";
import {
  EnvCompleteness,
  EnvMeterPumpPanels,
  EnvQualityCharts,
  EnvQualityMonthTable,
  EnvQualityTable,
  EnvSummaryCards,
  EnvWastewaterPanels,
} from "./EnvPanels";
import { EnvStaffSection, EnvStaffSkeleton } from "./EnvStaffSection";
import { EnvWasteSection } from "./EnvWasteSection";

type Param = string | string[] | undefined;

/**
 * Body of /dept/env (section water, phase 1). Values and aggregates are
 * public (no patient data; staff names / free text excluded); staff names
 * and problems text render only for an approved login (EnvStaffSection,
 * own Suspense). Data: erp.env_daily_record (manual entry), not HOSxP.
 */
export async function EnvDashboard({ searchParams }: { searchParams: Promise<{ fy?: Param; m?: Param }> }) {
  const { fy, m } = await searchParams;
  await connection();
  const today = todayIsoDate();
  const maxYear = fiscalYearOf(today);
  const resolved = resolveDeptPeriod(fy, m, ENV_MIN_FISCAL_YEAR, today);
  if (!resolved.ok) {
    return <FiscalYearError error={resolved.error} basePath={ENV_PATH} minYear={ENV_MIN_FISCAL_YEAR} maxYear={maxYear} />;
  }
  const { period } = resolved;
  const entryHref = `${ENV_ENTRY_PATH}?m=${period.month ?? today.slice(0, 7)}`;

  let data: EnvWaterData | null = null;
  let error: string | null = null;
  if (!isErpConfigured()) {
    error = "ยังไม่ได้ตั้งค่าฐานข้อมูล ERP จึงยังไม่มีข้อมูลสิ่งแวดล้อม";
  } else {
    try {
      data = await getEnvWaterData(period);
    } catch {
      error = "ไม่สามารถโหลดข้อมูลสิ่งแวดล้อมได้ในขณะนี้ กรุณาลองใหม่ภายหลัง";
    }
  }

  return (
    <div className="space-y-4">
      <DeptPeriodBar
        basePath={ENV_PATH}
        period={period}
        minYear={ENV_MIN_FISCAL_YEAR}
        maxYear={maxYear}
        today={today}
        actions={
          <>
            <Link href={entryHref} className={toolbarButtonClass}>
              <PencilLine aria-hidden="true" className="h-3.5 w-3.5" />
              บันทึกข้อมูล
            </Link>
            <DeptExcelButton
              url={`/api/dept/env/export?fy=${period.fiscalYear}&m=${period.month ?? "all"}`}
              fallbackName="env-water.xlsx"
              label="ดาวน์โหลด Excel ข้อมูลน้ำของช่วงที่เลือก"
            />
          </>
        }
      />
      {error || !data ? (
        <ClinicAlert>{error ?? "ไม่มีข้อมูล"}</ClinicAlert>
      ) : (
        <>
          <h2 className="text-base font-semibold">ระบบประปาและบำบัดน้ำเสีย</h2>
          <EnvCompleteness v={data.view} />
          <EnvSummaryCards v={data.view} />
          {data.view.granularity === "day" ? <EnvQualityCharts v={data.view} /> : <EnvQualityMonthTable v={data.view} />}
          <EnvQualityTable v={data.view} />
          <EnvWastewaterPanels v={data.view} />
          <EnvMeterPumpPanels v={data.view} />
          <Suspense fallback={<EnvStaffSkeleton />}>
            <EnvStaffSection period={period} />
          </Suspense>
        </>
      )}
      {/* phase 2: waste section (own data load and error) */}
      <EnvWasteSection period={period} today={today} />
    </div>
  );
}
