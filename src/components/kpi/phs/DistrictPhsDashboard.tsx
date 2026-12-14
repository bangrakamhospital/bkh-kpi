import { after, connection } from "next/server";
import { AlertTriangle, CalendarDays, Clock, Landmark } from "lucide-react";
import { HDC_MIN_FISCAL_YEAR, isDistrictKpiCode } from "@/lib/kpi/district-areas";
import { fiscalYearOf, todayIsoDate } from "@/lib/kpi/fiscal-year";
import { getPhsDistrictDashboard, type PhsDistrictDashboardData } from "@/lib/kpi/phs/district";
import { autoSyncIfStale } from "@/lib/kpi/phs/province-sync";
import { FiscalYearSelect } from "../FiscalYearSelect";
import { formatThaiDate } from "../format";
import { buildDistrictExtraRows } from "./district-extra";
import { DistrictExtraDetailButton } from "./DistrictExtraDetailButton";
import { DistrictPhsTable } from "./DistrictPhsTable";
import { PhsExcellenceSummary, PhsSummaryCards } from "./PhsSummary";
import { PhsExtraTable } from "./PhsExtraTable";
import { extraRowsExcel, formatDateTime, PHS_VIEW_TEXT } from "./phs-format";

/**
 * /district "ตัวชี้วัดทั้งอำเภอ": the provincial PHS-KPI list with the
 * district's own results from the district HDC database (never HOSxP),
 * next to the result the province reports for อ.บางระกำ (reference), then
 * the extra district HDC indicators. Same layout as /hospital (PhsDashboard).
 * HDC starts with FY2569, as does the provincial system.
 */
const MIN_FISCAL_YEAR = HDC_MIN_FISCAL_YEAR;
const BASE_PATH = "/district";

type Param = string | string[] | undefined;

function parseFiscalYear(raw: Param, maxYear: number): { year?: number; error?: string } {
  if (raw === undefined) return {};
  if (typeof raw !== "string" || !/^\d{4}$/.test(raw)) {
    return { error: "รูปแบบปีงบประมาณไม่ถูกต้อง (ตัวอย่าง: ?fy=2569)" };
  }
  const year = Number(raw);
  if (year < MIN_FISCAL_YEAR || year > maxYear) {
    return { error: `ปีงบประมาณต้องอยู่ในช่วง ${MIN_FISCAL_YEAR} ถึง ${maxYear}` };
  }
  return { year };
}

const alertClass =
  "rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200";
const warnClass =
  "flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200";

const buildHref = (fy: number) => `${BASE_PATH}?fy=${fy}`;

function provinceLine(d: PhsDistrictDashboardData): string {
  const p = d.province;
  if (!p.available) return "ผลจังหวัด: ฐานข้อมูลภายในไม่พร้อมใช้งาน";
  if (!p.hasSnapshot) return "ผลจังหวัด: ยังไม่เคยดึงข้อมูล";
  return `ผลจังหวัด ดึงล่าสุด ${formatDateTime(p.lastSyncAt)} (ข้อมูลเปลี่ยนล่าสุด ${formatDateTime(p.storedAt)})`;
}

export async function DistrictPhsDashboard({
  searchParams,
}: {
  searchParams: Promise<{ fy?: Param; code?: Param }>;
}) {
  const { fy, code } = await searchParams;
  await connection();
  const maxYear = fiscalYearOf(todayIsoDate());
  const { year, error } = parseFiscalYear(fy, maxYear);

  if (error) {
    return (
      <div className="space-y-4">
        <div role="alert" className={alertClass}>
          {error}
        </div>
        <FiscalYearSelect fiscalYear={maxYear} minYear={MIN_FISCAL_YEAR} maxYear={maxYear} buildHref={buildHref} />
      </div>
    );
  }

  const fiscalYear = year ?? maxYear;
  // Daily refresh of the provincial snapshot (shared with /hospital), after the response.
  after(() => autoSyncIfStale(fiscalYear));

  let data: PhsDistrictDashboardData | null = null;
  try {
    data = await getPhsDistrictDashboard(fiscalYear);
  } catch {
    data = null;
  }
  if (!data) {
    return (
      <div role="alert" className={alertClass}>
        ไม่สามารถโหลดข้อมูลตัวชี้วัดระดับอำเภอได้ กรุณาลองใหม่ภายหลัง
      </div>
    );
  }

  // Old links /district?code=<indicator>: open the matching popup.
  const openCode = typeof code === "string" && isDistrictKpiCode(code) ? code : null;
  const initialOpenId = openCode
    ? (Object.entries(data.detailCodes).find(([, c]) => c === openCode)?.[0] ?? null)
    : null;

  const extraRows = buildDistrictExtraRows(data.extras);
  const t = PHS_VIEW_TEXT.district;
  const actions = Object.fromEntries(
    extraRows.map((r) => [
      r.code,
      isDistrictKpiCode(r.code) ? (
        <DistrictExtraDetailButton
          code={r.code}
          label={`${t.extraIdPrefix}${r.no}`}
          title={r.title}
          criteria={r.criteria}
          definition={r.definition ?? null}
          fiscalYear={data.fiscalYear}
          defaultOpen={r.code === openCode}
        />
      ) : null,
    ]),
  );
  const own = data.rows.filter((r) => r.hospital && !r.hospital.error);
  const noHdcData = own.length > 0 && own.every((r) => r.hospital?.b === 0);
  const subtitle = `ผล HDC ข้อมูล ณ ${formatThaiDate(data.dataAsOf)} · ${provinceLine(data)}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-surface p-3 shadow-sm dark:border-zinc-800">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <CalendarDays aria-hidden="true" className="h-4 w-4 text-brand-700 dark:text-brand-300" />
              ปีงบประมาณ {data.fiscalYear}
            </span>
            <span className="inline-flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
              <Clock aria-hidden="true" className="h-4 w-4 text-brand-700 dark:text-brand-300" />
              ผล HDC ทั้งอำเภอ ข้อมูล ณ {formatThaiDate(data.dataAsOf)}
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-700 dark:text-zinc-300">
            <Landmark aria-hidden="true" className="h-3.5 w-3.5 text-brand-700 dark:text-brand-300" />
            {provinceLine(data)} · แหล่ง kpi.plkhealth.go.th
          </span>
        </div>
        <FiscalYearSelect
          fiscalYear={data.fiscalYear}
          minYear={MIN_FISCAL_YEAR}
          maxYear={maxYear}
          buildHref={buildHref}
        />
      </div>

      {data.province.lastFailureAt && (
        <p role="status" className={warnClass}>
          <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
          ดึงข้อมูลจังหวัดครั้งล่าสุด ({formatDateTime(data.province.lastFailureAt)}) ไม่สำเร็จ แสดงข้อมูลชุดเดิม
        </p>
      )}
      {data.province.fallbackYear !== null && (
        <p role="status" className={warnClass}>
          <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
          ยังไม่มีข้อมูลจังหวัดที่ดึงไว้ของปีงบ {data.fiscalYear} รายการและเกณฑ์ใช้ตามจังหวัดปีงบ {data.province.fallbackYear}
          {" "}และยังไม่มีผลจังหวัด
        </p>
      )}
      {noHdcData && (
        <p role="status" className={warnClass}>
          <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
          ฐาน HDC ยังไม่มีข้อมูลผลงานของปีงบนี้ (ข้อมูลล่าช้าตามการส่งของหน่วยบริการ)
        </p>
      )}

      <PhsSummaryCards rows={data.rows} view="district" />
      <PhsExcellenceSummary rows={data.rows} view="district" />
      <DistrictPhsTable
        rows={data.rows}
        months={data.months}
        fiscalYear={data.fiscalYear}
        dataAsOf={data.dataAsOf}
        subtitle={subtitle}
        extraExcel={extraRowsExcel(extraRows, "district")}
        detailCodes={data.detailCodes}
        ownNotes={data.ownNotes}
        initialOpenId={initialOpenId}
      />
      <PhsExtraTable rows={extraRows} view="district" actions={actions} />
    </div>
  );
}
