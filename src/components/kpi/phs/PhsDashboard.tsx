import { after, connection } from "next/server";
import { AlertTriangle, CalendarDays, Clock, Landmark } from "lucide-react";
import { fiscalYearOf, todayIsoDate } from "@/lib/kpi/fiscal-year";
import { getPhsDashboard } from "@/lib/kpi/phs/dashboard";
import { autoSyncIfStale } from "@/lib/kpi/phs/province-sync";
import { feasibilityOf } from "@/lib/kpi/phs/registry";
import type { PhsDashboardData } from "@/lib/kpi/phs/types";
import { FiscalYearSelect } from "../FiscalYearSelect";
import { formatThaiDate } from "../format";
import { PhsExcellenceSummary, PhsSummaryCards } from "./PhsSummary";
import { PhsSyncButton } from "./PhsSyncButton";
import { PhsExtraTable } from "./PhsExtraTable";
import { PhsTable } from "./PhsTable";
import { buildExtraRows, phsVillageLinks } from "./screening-links";
import { extraRowsExcel, formatDateTime } from "./phs-format";

/**
 * Oldest selectable year = the screening dashboard's (one selector for the
 * whole page). The provincial system starts with FY2569: earlier years show
 * hospital results only (no provincial sync / district results).
 */
const MIN_FISCAL_YEAR = 2560;
const PROVINCE_FIRST_FISCAL_YEAR = 2569;
const BASE_PATH = "/hospital";

type FyParam = string | string[] | undefined;

function parseFiscalYear(raw: FyParam, maxYear: number): { year?: number; error?: string } {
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

function provinceLine(d: PhsDashboardData): string {
  const p = d.province;
  if (!p.available) return "ข้อมูลจังหวัด: ฐานข้อมูลภายในไม่พร้อมใช้งาน";
  if (!p.hasSnapshot) return "ข้อมูลจังหวัด: ยังไม่เคยดึงข้อมูล";
  return `ข้อมูลจังหวัด ดึงล่าสุด ${formatDateTime(p.lastSyncAt)} (ข้อมูลเปลี่ยนล่าสุด ${formatDateTime(p.storedAt)})`;
}

export async function PhsDashboard({
  searchParams,
}: {
  searchParams: Promise<{ fy?: FyParam }>;
}) {
  const { fy } = await searchParams;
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
  // Daily refresh of the provincial snapshot, after the response is sent.
  if (fiscalYear >= PROVINCE_FIRST_FISCAL_YEAR) after(() => autoSyncIfStale(fiscalYear));

  let data: PhsDashboardData | null = null;
  try {
    data = await getPhsDashboard(fiscalYear);
  } catch {
    data = null;
  }
  if (!data) {
    return (
      <div role="alert" className={alertClass}>
        ไม่สามารถโหลดข้อมูลตัวชี้วัดได้ กรุณาลองใหม่ภายหลัง
      </div>
    );
  }

  const dataAsOf = data.hospital?.dataAsOf ?? todayIsoDate();
  // Derived on the server; the screening result itself never reaches the client.
  const villageLinks = phsVillageLinks(
    data.screening,
    Object.fromEntries(data.rows.map((r) => [r.id, feasibilityOf(r.id).hospitalKey])),
  );
  const extraRows = buildExtraRows(data.screening);
  const subtitle = `ผล รพ. ข้อมูล ณ ${formatThaiDate(dataAsOf)} · ${provinceLine(data)}`;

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
              ผล รพ. (HOSxP) ข้อมูล ณ {formatThaiDate(dataAsOf)}
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-700 dark:text-zinc-300">
            <Landmark aria-hidden="true" className="h-3.5 w-3.5 text-brand-700 dark:text-brand-300" />
            {provinceLine(data)} · แหล่ง kpi.plkhealth.go.th
          </span>
          {data.fiscalYear >= PROVINCE_FIRST_FISCAL_YEAR && <PhsSyncButton fiscalYear={data.fiscalYear} />}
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
      {data.fiscalYear < PROVINCE_FIRST_FISCAL_YEAR ? (
        <p role="status" className={warnClass}>
          <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
          จังหวัดเริ่มใช้ระบบ PHS-KPI ปีงบ {PROVINCE_FIRST_FISCAL_YEAR} ปีงบ {data.fiscalYear} จึงไม่มีผลอำเภอ
          รายการและเกณฑ์ใช้ตามจังหวัดปีงบ {data.province.fallbackYear ?? PROVINCE_FIRST_FISCAL_YEAR} (แสดงเพื่ออ้างอิงผล รพ. เท่านั้น)
        </p>
      ) : data.province.fallbackYear !== null && (
        <p role="status" className={warnClass}>
          <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
          ยังไม่มีข้อมูลจังหวัดที่ดึงไว้ของปีงบ {data.fiscalYear} รายการและเกณฑ์ใช้ตามจังหวัดปีงบ {data.province.fallbackYear}
          {" "}และยังไม่มีผลอำเภอ
        </p>
      )}

      <PhsSummaryCards rows={data.rows} />
      <PhsExcellenceSummary rows={data.rows} />
      <PhsTable
        rows={data.rows}
        months={data.months}
        fiscalYear={data.fiscalYear}
        dataAsOf={dataAsOf}
        subtitle={subtitle}
        villageLinks={villageLinks}
        extraExcel={extraRowsExcel(extraRows, "hospital")}
      />
      <PhsExtraTable rows={extraRows} />
    </div>
  );
}
