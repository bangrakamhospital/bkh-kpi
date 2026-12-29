import Link from "next/link";
import { LogIn } from "lucide-react";
import { ClinicAlert } from "@/components/kpi/clinic/FiscalYearBar";
import { formatNumber } from "@/components/kpi/format";
import { periodClass } from "@/components/kpi/overview/table-styles";
import { hasApprovedSession } from "@/lib/auth/guard";
import { loginRedirectPath } from "@/lib/auth/protected-paths";
import { deptExpenseMonthTotals } from "@/lib/dept/expense";
import type { DeptExpenseMonthTotal } from "@/lib/dept/expense-types";
import { isErpConfigured } from "@/lib/erp/db";
import { getEyeFinance } from "@/lib/kpi/dept-eye";
import { buildEyeFinanceView } from "@/lib/kpi/dept-eye-finance-view";
import type { EyeFinance, EyePeriod } from "@/lib/kpi/dept-eye-types";
import { fiscalYearRange } from "@/lib/kpi/fiscal-year";
import { ExpenseManager } from "../ExpenseManager";
import { periodLabel } from "../period";
import {
  EyeFinanceCards,
  EyeMonthFinanceTable,
  EyeSurgeryBreakdown,
  EyeSurgeryRevenueChart,
} from "./EyeFinancePanels";
import { eyeHref } from "./EyePeriodBar";

/**
 * Finance part of /dept/eye: login only (same rule as /clinic revenue).
 * Without an approved session only a login prompt is rendered, and no
 * finance query runs. Must sit inside its own <Suspense> (reads the
 * session cookie) and outside any "use cache" scope.
 */
export async function EyeFinanceSection({ period }: { period: EyePeriod }) {
  const returnTo = eyeHref(period.fiscalYear, period.month);
  if (!(await hasApprovedSession())) {
    return (
      <section
        aria-label="รายได้และรายจ่าย"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-zinc-300 bg-surface p-4 dark:border-zinc-700"
      >
        <div>
          <h2 className="text-base font-semibold">รายได้และรายจ่ายของคลินิก</h2>
          <p className={periodClass}>{periodLabel(period)}</p>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            ข้อมูลการเงิน (รายได้ OPD รายได้จากผ่าตัด รายจ่าย และสุทธิ) แสดงเฉพาะผู้ที่เข้าสู่ระบบ
          </p>
        </div>
        <Link
          href={loginRedirectPath(returnTo)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          <LogIn aria-hidden="true" className="h-4 w-4" />
          เข้าสู่ระบบ
        </Link>
      </section>
    );
  }

  let fin: EyeFinance;
  try {
    fin = await getEyeFinance(period.fiscalYear);
  } catch {
    return <ClinicAlert>ไม่สามารถโหลดข้อมูลรายได้ได้ในขณะนี้ กรุณาลองใหม่ภายหลัง</ClinicAlert>;
  }

  let expenses: DeptExpenseMonthTotal[] | null = null;
  if (isErpConfigured()) {
    try {
      expenses = await deptExpenseMonthTotals("eye", period.fiscalYear);
    } catch {
      expenses = null;
    }
  }
  const { lastMonth, totals, surgeryBuckets, granularity, monthRows, coding } = buildEyeFinanceView(
    fin,
    expenses,
    period,
  );
  const formMonths = fiscalYearRange(period.fiscalYear).months;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">รายได้และรายจ่ายของคลินิก</h2>
        <p className={periodClass}>{periodLabel(period)}</p>
      </div>
      <p className="-mt-3 text-xs text-zinc-600 dark:text-zinc-400">
        รายได้ = ค่ารักษาที่เรียกเก็บ (ประมาณการ ไม่ใช่เงินที่ได้รับจริง) รายได้รวมคลินิก = OPD คลินิกตา + ผู้ป่วยหอผู้ป่วยตาทั้งหมด
        (ผ่าตัดต้อกระจก + ต้อเนื้อ + อื่นๆ) ไม่นับซ้ำ รายจ่าย = รายการที่กรอกเอง เช่น ค่าจ้างจักษุแพทย์
      </p>
      {expenses === null && (
        <ClinicAlert>อ่านข้อมูลรายจ่ายไม่ได้ (ยังไม่ได้ตั้งค่าฐานข้อมูล ERP หรือฐานข้อมูลไม่พร้อม) จึงไม่แสดงรายจ่ายและสุทธิ</ClinicAlert>
      )}
      <p className="text-xs text-zinc-600 dark:text-zinc-400">
        <span className="font-medium text-brand-800 dark:text-brand-200">{periodLabel(period)} · </span>
        {coding.admissions === 0
          ? "หอผู้ป่วยตา: ไม่มีผู้ป่วยรับไว้ในช่วงนี้"
          : `หอผู้ป่วยตา: รับไว้ในช่วงนี้ ${formatNumber(coding.admissions)} ราย ในจำนวนนี้ยังไม่มีรหัสผ่าตัดต้อเนื้อ/ต้อกระจก ${formatNumber(coding.withoutCode)} ราย (รอลงรหัสหรือผ่าตัดอื่น ตัวเลขผ่าตัดช่วงล่าสุดอาจเพิ่มขึ้นหลังลงรหัส)`}
      </p>
      <EyeFinanceCards t={totals} period={period} />
      <EyeSurgeryRevenueChart buckets={surgeryBuckets} granularity={granularity} period={period} />
      <EyeSurgeryBreakdown ward={totals.ward} period={period} />
      <EyeMonthFinanceTable rows={monthRows} period={period} />
      <ExpenseManager
        dept="eye"
        fiscalYear={period.fiscalYear}
        months={formMonths}
        lastMonth={lastMonth}
        selectedMonth={period.month}
      />
    </div>
  );
}
