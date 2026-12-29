import { Banknote, Calculator, HandCoins, Receipt, Scissors, Stethoscope } from "lucide-react";
import { ClinicPanel } from "@/components/kpi/clinic/ClinicPanel";
import { type ClinicColumn, ClinicTable } from "@/components/kpi/clinic/ClinicTable";
import { STAT_TONES, StatCard } from "@/components/kpi/clinic/StatCard";
import { ChartCard } from "@/components/kpi/overview/ChartCard";
import { formatNumber, formatThaiMonthShort } from "@/components/kpi/format";
import {
  tableClass,
  tdClass,
  tdRightClass,
  theadClass,
  thClass,
  thRightClass,
  trClass,
} from "@/components/kpi/overview/table-styles";
import type { EyeFinanceBucket, EyePeriod, EyeWardMoney, EyeWardType } from "@/lib/kpi/dept-eye-types";
import { bahtText } from "../format";
import { entryPeriodLabel, fiscalYearToDateLabel, periodLabel } from "../period";
import { StackedBars } from "../StackedBars";
import { bucketLabel, bucketTitle } from "./buckets";

export const WARD_LABELS: Record<EyeWardType, string> = {
  CATARACT: "ผ่าตัดต้อกระจก",
  PTERYGIUM: "ผ่าตัดต้อเนื้อ",
  OTHER: "หอผู้ป่วยตา อื่นๆ / ยังไม่ลงรหัส",
};

const ROSE = "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300";
const TEAL = "bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300";

export interface FinanceTotals {
  opdBaht: number;
  ward: Record<EyeWardType, EyeWardMoney>;
  revenueBaht: number;
  /** null = expenses not available (ERP database not configured / error). */
  expenseBaht: number | null;
}

/** Headline money of the selected period (login only). */
export function EyeFinanceCards({ t, period }: { t: FinanceTotals; period: EyePeriod }) {
  const label = periodLabel(period);
  // expenses are entered per month, so they are not cut at the data date
  const expenseLabel = entryPeriodLabel(period.fiscalYear, period.month, period.end.slice(0, 7));
  const net = t.expenseBaht === null ? null : t.revenueBaht - t.expenseBaht;
  const perCase = (w: EyeWardMoney) =>
    w.admissions > 0 ? `${formatNumber(w.admissions)} ราย · เฉลี่ย ${bahtText(w.baht / w.admissions)} บาท/ราย` : "ไม่มีรายการ";
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <StatCard
        title="รายได้ OPD คลินิกตา (บาท)"
        period={label}
        value={bahtText(t.opdBaht)}
        sub="ค่ารักษาของ visit คลินิกตา (เหมือนหน้าประมาณการรายได้แยกคลินิก)"
        Icon={Stethoscope}
        tone={STAT_TONES.sky}
      />
      <StatCard
        title="รายได้ผ่าตัดต้อกระจก (บาท)"
        period={label}
        value={bahtText(t.ward.CATARACT.baht)}
        sub={perCase(t.ward.CATARACT)}
        Icon={Scissors}
        tone={STAT_TONES.violet}
      />
      <StatCard
        title="รายได้ผ่าตัดต้อเนื้อ (บาท)"
        period={label}
        value={bahtText(t.ward.PTERYGIUM.baht)}
        sub={perCase(t.ward.PTERYGIUM)}
        Icon={Scissors}
        tone={STAT_TONES.amber}
      />
      <StatCard
        title="รายได้รวมคลินิก (บาท)"
        period={label}
        value={bahtText(t.revenueBaht)}
        sub={`OPD + หอผู้ป่วยตาทั้งหมด (รวมอื่นๆ ${bahtText(t.ward.OTHER.baht)} บาท)`}
        Icon={HandCoins}
        tone={STAT_TONES.emerald}
      />
      <StatCard
        title="รายจ่ายคลินิก (บาท)"
        period={expenseLabel}
        value={t.expenseBaht === null ? "-" : bahtText(t.expenseBaht)}
        sub={
          t.expenseBaht === null
            ? "อ่านข้อมูลรายจ่ายไม่ได้"
            : "รายจ่ายเหมาทั้งเดือน เฉพาะรายการที่กรอก เช่น ค่าจ้างจักษุแพทย์ (ไม่รวมรายการเดือนล่วงหน้า)"
        }
        Icon={Receipt}
        tone={ROSE}
      />
      <StatCard
        title="สุทธิ (รายได้ − รายจ่าย) (บาท)"
        period={label}
        value={net === null ? "-" : bahtText(net)}
        sub={
          period.closed
            ? "รายได้ของช่วงนี้ − รายจ่ายของเดือนในช่วงนี้ (ประมาณการจากค่ารักษาที่เรียกเก็บ ไม่ใช่เงินที่ได้รับจริง)"
            : "รายได้ถึงวันที่มีข้อมูล − รายจ่ายเหมาทั้งเดือนของเดือนในช่วงนี้ (เดือนปัจจุบันยังไม่สิ้นสุด สุทธิจึงอาจต่ำกว่าเมื่อจบเดือน) ประมาณการจากค่ารักษาที่เรียกเก็บ"
        }
        Icon={net !== null && net < 0 ? Calculator : Banknote}
        tone={TEAL}
      />
    </div>
  );
}

/** Eye-ward revenue per discharge day (month view) or month (year view). */
export function EyeSurgeryRevenueChart({
  buckets,
  granularity,
  period,
}: {
  buckets: EyeFinanceBucket[];
  granularity: "day" | "month";
  period: EyePeriod;
}) {
  const per = granularity === "day" ? "รายวัน" : "รายเดือน";
  const types: EyeWardType[] = ["CATARACT", "PTERYGIUM", "OTHER"];
  const colors: Record<EyeWardType, string> = {
    CATARACT: "bg-violet-500/80 dark:bg-violet-500/70",
    PTERYGIUM: "bg-amber-500/80 dark:bg-amber-500/70",
    OTHER: "bg-zinc-400/80 dark:bg-zinc-500/70",
  };
  const table = (
    <table className={tableClass}>
      <thead className={theadClass}>
        <tr>
          <th scope="col" className={thClass}>{granularity === "day" ? "วันที่จำหน่าย" : "เดือน"}</th>
          {types.map((t) => (
            <th key={t} scope="col" className={thRightClass}>{WARD_LABELS[t]} (บาท)</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {buckets.map((b) => (
          <tr key={b.key} className={trClass}>
            <th scope="row" className={`${tdClass} text-left font-normal`}>{bucketTitle(b.key)}</th>
            {types.map((t) => (
              <td key={t} className={tdRightClass}>
                {bahtText(b.ward[t].baht)}
                <span className="block text-xs text-zinc-600 dark:text-zinc-400">{formatNumber(b.ward[t].admissions)} ราย</span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <ChartCard
      title={`รายได้จากผ่าตัด${per} แยกต้อกระจก / ต้อเนื้อ`}
      period={periodLabel(period)}
      chart={
        <>
          <p className="mb-2 text-xs text-zinc-600 dark:text-zinc-400">
            ค่ารักษาทั้ง admission (an_stat) ของผู้ป่วยหอผู้ป่วยตา ตามวันจำหน่าย (ผ่าตัดแบบ day surgery จำหน่ายวันเดียวกัน)
          </p>
          <StackedBars
            labels={buckets.map((b) => bucketLabel(b.key))}
            titles={buckets.map((b) => bucketTitle(b.key))}
            ariaLabel={`แผนภูมิแท่งรายได้จากผ่าตัด${per}`}
            format={bahtText}
            series={types.map((t) => ({
              label: WARD_LABELS[t],
              colorClass: colors[t],
              values: buckets.map((b) => b.ward[t].baht),
            }))}
          />
        </>
      }
      table={table}
    />
  );
}

/** Surgery revenue of the period by income group and admission type. */
export function EyeSurgeryBreakdown({
  ward,
  period,
}: {
  ward: Record<EyeWardType, EyeWardMoney>;
  period: EyePeriod;
}) {
  type Row = EyeWardMoney;
  const columns: ClinicColumn<Row>[] = [
    { header: "ราย", cell: (r) => formatNumber(r.admissions) },
    { header: "หัตถการ/วิสัญญี", cell: (r) => bahtText(r.procedureBaht) },
    { header: "อวัยวะเทียม/อุปกรณ์ (เลนส์)", cell: (r) => bahtText(r.deviceBaht) },
    { header: "ยา", cell: (r) => bahtText(r.drugBaht) },
    { header: "ค่าห้อง", cell: (r) => bahtText(r.roomBaht) },
    { header: "อื่นๆ", cell: (r) => bahtText(r.otherBaht) },
    { header: "รวม", cell: (r) => bahtText(r.baht), className: "font-semibold" },
    { header: "เฉลี่ย/ราย", cell: (r) => (r.admissions > 0 ? bahtText(r.baht / r.admissions) : "-") },
  ];
  const types: EyeWardType[] = ["CATARACT", "PTERYGIUM", "OTHER"];
  const sum = types.reduce<Row>(
    (a, t) => {
      const w = ward[t];
      return {
        admissions: a.admissions + w.admissions,
        baht: a.baht + w.baht,
        procedureBaht: a.procedureBaht + w.procedureBaht,
        deviceBaht: a.deviceBaht + w.deviceBaht,
        drugBaht: a.drugBaht + w.drugBaht,
        roomBaht: a.roomBaht + w.roomBaht,
        otherBaht: a.otherBaht + w.otherBaht,
      };
    },
    { admissions: 0, baht: 0, procedureBaht: 0, deviceBaht: 0, drugBaht: 0, roomBaht: 0, otherBaht: 0 },
  );
  return (
    <ClinicPanel
      title="รายได้จากผ่าตัด แยกหมวดค่ารักษา (บาท)"
      period={periodLabel(period)}
      note="หมวดตาม an_stat (หมวดค่ารักษา income_group): หัตถการ/วิสัญญี inc06, อวัยวะเทียม/อุปกรณ์ inc08 (เลนส์แก้วตาเทียม), ยา inc12, ค่าห้อง inc16 ประเภท: มีรหัสต้อกระจก = ต้อกระจก (แม้มีรหัสต้อเนื้อด้วย), มีเฉพาะต้อเนื้อ = ต้อเนื้อ, ไม่มีทั้งสอง = อื่นๆ / ยังไม่ลงรหัส"
    >
      <div className="mt-3">
        <ClinicTable<Row>
          rowHeader="ประเภท"
          columns={columns}
          rows={types.map((t) => ({ key: t, label: WARD_LABELS[t], row: ward[t] }))}
          footer={[{ key: "sum", label: "รวมหอผู้ป่วยตา", row: sum }]}
          minWidthClass="min-w-[52rem]"
        />
      </div>
    </ClinicPanel>
  );
}

export interface MonthMoneyRow {
  month: string;
  opdBaht: number;
  cataractBaht: number;
  pterygiumBaht: number;
  otherWardBaht: number;
  revenueBaht: number;
  expenseBaht: number | null;
}

/** Revenue vs expense per month of the fiscal year (login only). */
export function EyeMonthFinanceTable({ rows, period }: { rows: MonthMoneyRow[]; period: EyePeriod }) {
  const money = (n: number | null) => (n === null ? "-" : bahtText(n));
  const columns: ClinicColumn<MonthMoneyRow>[] = [
    { header: "OPD คลินิก", cell: (r) => money(r.opdBaht) },
    { header: "ผ่าตัดต้อกระจก", cell: (r) => money(r.cataractBaht) },
    { header: "ผ่าตัดต้อเนื้อ", cell: (r) => money(r.pterygiumBaht) },
    { header: "หอตา อื่นๆ", cell: (r) => money(r.otherWardBaht) },
    { header: "รายได้รวม", cell: (r) => money(r.revenueBaht), className: "font-semibold" },
    { header: "รายจ่าย", cell: (r) => money(r.expenseBaht) },
    {
      header: "สุทธิ",
      cell: (r) => money(r.expenseBaht === null ? null : r.revenueBaht - r.expenseBaht),
      className: (r) =>
        r.expenseBaht !== null && r.revenueBaht - r.expenseBaht < 0
          ? "font-semibold text-red-700 dark:text-red-300"
          : "font-semibold",
    },
  ];
  const total = rows.reduce<MonthMoneyRow>(
    (a, r) => ({
      month: "",
      opdBaht: a.opdBaht + r.opdBaht,
      cataractBaht: a.cataractBaht + r.cataractBaht,
      pterygiumBaht: a.pterygiumBaht + r.pterygiumBaht,
      otherWardBaht: a.otherWardBaht + r.otherWardBaht,
      revenueBaht: a.revenueBaht + r.revenueBaht,
      expenseBaht: a.expenseBaht === null || r.expenseBaht === null ? null : a.expenseBaht + r.expenseBaht,
    }),
    { month: "", opdBaht: 0, cataractBaht: 0, pterygiumBaht: 0, otherWardBaht: 0, revenueBaht: 0, expenseBaht: 0 },
  );
  return (
    <ClinicPanel
      title="รายได้เทียบรายจ่ายรายเดือน (บาท)"
      period={fiscalYearToDateLabel(period)}
      note="รายได้ = ค่ารักษาที่เรียกเก็บ: OPD ตามวันที่มารับบริการ, หอผู้ป่วยตาตามวันจำหน่าย ไม่นับซ้ำ (visit ที่ admit มีเฉพาะรายการ OPD) รายจ่าย = ผลรวมรายการที่กรอกในเดือนนั้น"
    >
      <div className="mt-3">
        <ClinicTable<MonthMoneyRow>
          rowHeader="เดือน"
          columns={columns}
          rows={rows.map((r) => ({ key: r.month, label: formatThaiMonthShort(r.month), row: r }))}
          footer={[{ key: "total", label: "รวม", row: total }]}
          minWidthClass="min-w-[52rem]"
        />
      </div>
    </ClinicPanel>
  );
}
