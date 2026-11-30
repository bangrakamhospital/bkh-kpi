import { connection } from "next/server";
import {
  getElderlyScreening,
  getVaccineCoverage,
} from "@/lib/kpi/district-center";
import type { CenterSummary } from "@/lib/kpi/district-center-types";
import { HDC_MIN_FISCAL_YEAR } from "@/lib/kpi/district-areas";
import { fiscalYearOf, todayIsoDate } from "@/lib/kpi/fiscal-year";
import { ClinicAlert, parseFiscalYear, type FyParam } from "../clinic/FiscalYearBar";
import { CenterCoverageView } from "./CenterCoverageView";

export type CenterCoverageKind = "vaccine" | "elderly";

const LABEL: Record<CenterCoverageKind, string> = {
  vaccine: "ความครอบคลุมวัคซีนเด็ก 0–5 ปี",
  elderly: "การคัดกรองผู้สูงอายุ",
};

export async function CenterCoverageDashboard({
  kind,
  searchParams,
}: {
  kind: CenterCoverageKind;
  searchParams: Promise<{ fy?: FyParam }>;
}) {
  const { fy } = await searchParams;
  await connection();
  const maxYear = fiscalYearOf(todayIsoDate());
  const { year, error } = parseFiscalYear(fy, HDC_MIN_FISCAL_YEAR, maxYear);

  if (error) return <ClinicAlert>{error}</ClinicAlert>;

  let data: CenterSummary | null = null;
  try {
    data =
      kind === "vaccine"
        ? await getVaccineCoverage(year ?? maxYear)
        : await getElderlyScreening(year ?? maxYear);
  } catch {
    data = null;
  }

  if (!data) {
    return (
      <ClinicAlert>
        ไม่สามารถโหลดข้อมูล{LABEL[kind]}ได้ในขณะนี้ กรุณาลองใหม่ภายหลัง
      </ClinicAlert>
    );
  }

  return (
    <CenterCoverageView
      summary={data}
      minYear={HDC_MIN_FISCAL_YEAR}
      maxYear={maxYear}
    />
  );
}
