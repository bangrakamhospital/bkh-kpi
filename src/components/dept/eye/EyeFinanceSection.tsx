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
import type {
  EyeFinance,
  EyeFinanceBucket,
  EyePeriod,
  EyeWardMoney,
  EyeWardType,
} from "@/lib/kpi/dept-eye-types";
import { fiscalYearRange } from "@/lib/kpi/fiscal-year";
import { ExpenseManager } from "../ExpenseManager";
import { periodLabel } from "../period";
import {
  EyeFinanceCards,
  EyeMonthFinanceTable,
  EyeSurgeryBreakdown,
  EyeSurgeryRevenueChart,
  type FinanceTotals,
  type MonthMoneyRow,
} from "./EyeFinancePanels";
import { eyeHref } from "./EyePeriodBar";

const TYPES: readonly EyeWardType[] = ["CATARACT", "PTERYGIUM", "OTHER"];

function sumWard(buckets: readonly EyeFinanceBucket[], t: EyeWardType): EyeWardMoney {
  const z: EyeWardMoney = {
    admissions: 0,
    baht: 0,
    procedureBaht: 0,
    deviceBaht: 0,
    drugBaht: 0,
    roomBaht: 0,
    otherBaht: 0,
  };
  for (const b of buckets) {
    const w = b.ward[t];
    z.admissions += w.admissions;
    z.baht += w.baht;
    z.procedureBaht += w.procedureBaht;
    z.deviceBaht += w.deviceBaht;
    z.drugBaht += w.drugBaht;
    z.roomBaht += w.roomBaht;
    z.otherBaht += w.otherBaht;
  }
  return z;
}

/** Day buckets of the selected month (every day up to the period end). */
function dayBuckets(fin: EyeFinance, period: EyePeriod): EyeFinanceBucket[] {
  const byDay = new Map(fin.days.map((d) => [d.key, d]));
  const lastDay = Number(period.end.slice(8, 10));
  return Array.from({ length: lastDay }, (_, i) => {
    const key = `${period.month}-${String(i + 1).padStart(2, "0")}`;
    return (
      byDay.get(key) ?? {
        key,
        opdVisits: 0,
        opdBaht: 0,
        ward: {
          CATARACT: sumWard([], "CATARACT"),
          PTERYGIUM: sumWard([], "PTERYGIUM"),
          OTHER: sumWard([], "OTHER"),
        },
        revenueBaht: 0,
      }
    );
  });
}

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
  const expenseOf = (month: string): number | null =>
    expenses ? (expenses.find((e) => e.month === month)?.baht ?? 0) : null;

  const lastMonth = period.end.slice(0, 7);
  const fyMonths = fin.months.filter((m) => m.key <= lastMonth);
  const selected = period.month ? fin.months.filter((m) => m.key === period.month) : fyMonths;
  const ward = Object.fromEntries(TYPES.map((t) => [t, sumWard(selected, t)])) as Record<
    EyeWardType,
    EyeWardMoney
  >;
  const opdBaht = selected.reduce((s, m) => s + m.opdBaht, 0);
  const expenseBaht = expenses
    ? selected.reduce((s, m) => s + (expenseOf(m.key) ?? 0), 0)
    : null;
  const totals: FinanceTotals = {
    opdBaht,
    ward,
    revenueBaht: opdBaht + TYPES.reduce((s, t) => s + ward[t].baht, 0),
    expenseBaht,
  };

  const monthRows: MonthMoneyRow[] = fyMonths.map((m) => ({
    month: m.key,
    opdBaht: m.opdBaht,
    cataractBaht: m.ward.CATARACT.baht,
    pterygiumBaht: m.ward.PTERYGIUM.baht,
    otherWardBaht: m.ward.OTHER.baht,
    revenueBaht: m.revenueBaht,
    expenseBaht: expenseOf(m.key),
  }));

  const formMonths = fiscalYearRange(period.fiscalYear).months;
  const codingRows = fin.wardCoding.filter((r) => (period.month ? r.month === period.month : r.month <= lastMonth));
  const coding = {
    admissions: codingRows.reduce((s, r) => s + r.admissions, 0),
    withoutCode: codingRows.reduce((s, r) => s + r.withoutCode, 0),
  };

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
      <EyeSurgeryRevenueChart
        buckets={period.month ? dayBuckets(fin, period) : fyMonths}
        granularity={period.month ? "day" : "month"}
        period={period}
      />
      <EyeSurgeryBreakdown ward={ward} period={period} />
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
