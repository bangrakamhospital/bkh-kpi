import { connection } from "next/server";
import { HDC_MIN_FISCAL_YEAR } from "@/lib/kpi/district-areas";
import { getVulnerableSummary } from "@/lib/kpi/district-vulnerable";
import type { VulnerableSummary } from "@/lib/kpi/district-vulnerable-items";
import { fiscalYearOf, todayIsoDate } from "@/lib/kpi/fiscal-year";
import {
  ClinicAlert,
  FiscalYearError,
  parseFiscalYear,
  type FyParam,
} from "../../clinic/FiscalYearBar";
import { VulnerableMapView } from "./VulnerableMapView";

export async function VulnerableMapDashboard({
  searchParams,
}: {
  searchParams: Promise<{ fy?: FyParam }>;
}) {
  const { fy } = await searchParams;
  await connection();
  const maxYear = fiscalYearOf(todayIsoDate());
  const { year, error } = parseFiscalYear(fy, HDC_MIN_FISCAL_YEAR, maxYear);

  if (error) {
    return (
      <FiscalYearError
        error={error}
        basePath="/district/center/map"
        minYear={HDC_MIN_FISCAL_YEAR}
        maxYear={maxYear}
      />
    );
  }

  let data: VulnerableSummary | null = null;
  try {
    data = await getVulnerableSummary(year ?? maxYear);
  } catch {
    data = null;
  }

  if (!data) {
    return (
      <ClinicAlert>
        ไม่สามารถโหลดข้อมูลกลุ่มเปราะบางได้ในขณะนี้ กรุณาลองใหม่ภายหลัง
      </ClinicAlert>
    );
  }

  return <VulnerableMapView summary={data} maxYear={maxYear} />;
}
