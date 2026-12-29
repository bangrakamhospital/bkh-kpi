import Link from "next/link";
import { CalendarCheck, Lock, LogIn, Scissors, Stethoscope, Users } from "lucide-react";
import { ClinicPanel } from "@/components/kpi/clinic/ClinicPanel";
import { type ClinicColumn, ClinicTable } from "@/components/kpi/clinic/ClinicTable";
import { STAT_TONES, StatCard } from "@/components/kpi/clinic/StatCard";
import { ChartCard } from "@/components/kpi/overview/ChartCard";
import { formatNumber } from "@/components/kpi/format";
import {
  subClass,
  tableClass,
  tdClass,
  tdRightClass,
  theadClass,
  thClass,
  thRightClass,
  trClass,
} from "@/components/kpi/overview/table-styles";
import type { EyeCounts, EyeDxRow, EyeOpsBucket, EyePeriod } from "@/lib/kpi/dept-eye-types";
import { countText, SUPPRESSION_NOTE } from "../format";
import { periodLabel } from "../period";
import { StackedBars } from "../StackedBars";
import { bucketLabel, bucketTitle } from "./buckets";

const unit = (c: EyeCounts) => (c.granularity === "day" ? "วัน" : "เดือน");

/** Headline counts (public). */
export function EyeCountCards({ c }: { c: EyeCounts }) {
  const period = periodLabel(c.period);
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="ยอดตรวจ (visit)"
        period={period}
        value={countText(c.visits)}
        sub={`เปิดคลินิก ${formatNumber(c.clinicDays)} วัน`}
        Icon={Stethoscope}
        tone={STAT_TONES.sky}
      />
      <StatCard
        title="ผู้ป่วย (คน ไม่ซ้ำ)"
        period={period}
        value={countText(c.persons)}
        sub="นับคนไม่ซ้ำในช่วงที่เลือก"
        Icon={Users}
        tone={STAT_TONES.emerald}
      />
      <StatCard
        title="ผ่าตัดต้อเนื้อ (ครั้ง)"
        period={period}
        value={countText(c.pterygium)}
        sub="ICD-9-CM 11.3x ตามวันผ่าตัด"
        Icon={Scissors}
        tone={STAT_TONES.amber}
      />
      <StatCard
        title="ผ่าตัดต้อกระจก (ครั้ง)"
        period={period}
        value={countText(c.cataract)}
        sub="ICD-9-CM 13.1x–13.6x ตามวันผ่าตัด"
        Icon={CalendarCheck}
        tone={STAT_TONES.violet}
      />
    </div>
  );
}

function BucketTable({
  unitLabel,
  keys,
  columns,
}: {
  unitLabel: string;
  keys: string[];
  columns: { header: string; value: (i: number) => number | null }[];
}) {
  return (
    <table className={tableClass}>
      <thead className={theadClass}>
        <tr>
          <th scope="col" className={thClass}>{unitLabel}</th>
          {columns.map((col) => (
            <th key={col.header} scope="col" className={thRightClass}>{col.header}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {keys.map((key, i) => (
          <tr key={key} className={trClass}>
            <th scope="row" className={`${tdClass} text-left font-normal`}>{bucketTitle(key)}</th>
            {columns.map((col) => (
              <td key={col.header} className={tdRightClass}>{countText(col.value(i))}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Visits per day (month view) or per month (year view), public. */
export function EyeVisitsChart({ c }: { c: EyeCounts }) {
  const keys = c.buckets.map((b) => b.key);
  const per = c.granularity === "day" ? "รายวัน" : "รายเดือน";
  return (
    <ChartCard
      title={`ยอดตรวจ${per}`}
      period={periodLabel(c.period)}
      badge={`รวม ${countText(c.visits)} visit`}
      chart={
        <>
          <p className="mb-2 text-xs text-zinc-600 dark:text-zinc-400">
            visit ที่แผนกหลัก (main_dep) เป็นคลินิกตา ตามวันที่มารับบริการ
          </p>
          <StackedBars
            labels={keys.map(bucketLabel)}
            titles={keys.map(bucketTitle)}
            ariaLabel={`แผนภูมิแท่งยอดตรวจ${per}`}
            series={[
              {
                label: "visit",
                colorClass: "bg-sky-500/80 dark:bg-sky-500/70",
                values: c.buckets.map((b) => b.visits),
              },
            ]}
          />
        </>
      }
      table={
        <BucketTable unitLabel={unit(c)} keys={keys} columns={[{ header: "visit", value: (i) => c.buckets[i].visits }]} />
      }
    />
  );
}

/**
 * Operations per bucket. Public: per month (year view, suppressed values).
 * Login only: per day (EyeDailyOpsSection, exact values, `loginOnly`).
 */
export function EyeOpsChart({
  period,
  granularity,
  buckets,
  pterygium,
  cataract,
  loginOnly = false,
}: {
  period: EyePeriod;
  granularity: "day" | "month";
  buckets: EyeOpsBucket[];
  pterygium: number | null;
  cataract: number | null;
  loginOnly?: boolean;
}) {
  const keys = buckets.map((b) => b.key);
  const per = granularity === "day" ? "รายวัน" : "รายเดือน";
  return (
    <ChartCard
      title={`จำนวนผ่าตัด${per}`}
      period={periodLabel(period)}
      badge={`ต้อเนื้อ ${countText(pterygium)} · ต้อกระจก ${countText(cataract)}`}
      chart={
        <>
          <p className="mb-2 text-xs text-zinc-600 dark:text-zinc-400">
            {loginOnly && (
              <span className="mr-1 inline-flex items-center gap-1 font-medium text-brand-800 dark:text-brand-200">
                <Lock aria-hidden="true" className="h-3 w-3" />
                เฉพาะผู้เข้าสู่ระบบ (ตัวเลขจริง ไม่ปกปิด) ·
              </span>
            )}
            admission ที่มีรหัสหัตถการ (iptoprt) ต้อเนื้อ 11.3x / ต้อกระจก 13.1x–13.6x ตามวันผ่าตัด
          </p>
          <StackedBars
            labels={keys.map(bucketLabel)}
            titles={keys.map(bucketTitle)}
            ariaLabel={`แผนภูมิแท่งจำนวนผ่าตัด${per} แยกต้อเนื้อและต้อกระจก`}
            series={[
              {
                label: "ต้อกระจก",
                colorClass: "bg-violet-500/80 dark:bg-violet-500/70",
                values: buckets.map((b) => b.cataract),
              },
              {
                label: "ต้อเนื้อ",
                colorClass: "bg-amber-500/80 dark:bg-amber-500/70",
                values: buckets.map((b) => b.pterygium),
              },
            ]}
          />
        </>
      }
      table={
        <BucketTable
          unitLabel={granularity === "day" ? "วัน" : "เดือน"}
          keys={keys}
          columns={[
            { header: "ต้อเนื้อ", value: (i) => buckets[i].pterygium },
            { header: "ต้อกระจก", value: (i) => buckets[i].cataract },
          ]}
        />
      }
    />
  );
}

/** Placeholder of the daily operations without an approved login (no counts at all). */
export function EyeDailyOpsLocked({ period, loginHref }: { period: EyePeriod; loginHref: string }) {
  return (
    <ClinicPanel
      title="จำนวนผ่าตัดรายวัน"
      period={periodLabel(period)}
      note="จำนวนผ่าตัดต้อเนื้อ / ต้อกระจกรายวัน แสดงเฉพาะผู้ที่เข้าสู่ระบบ ยอดรวมของเดือนดูได้ที่การ์ดด้านบน และยอดรายเดือนดูได้ในมุมมองทั้งปี"
    >
      <Link
        href={loginHref}
        className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
      >
        <LogIn aria-hidden="true" className="h-4 w-4" />
        เข้าสู่ระบบ
      </Link>
    </ClinicPanel>
  );
}

/** Top ICD-10 of the clinic visits. */
export function EyeDxTable({ c }: { c: EyeCounts }) {
  const columns: ClinicColumn<EyeDxRow>[] = [
    { header: "visit (ทุกตำแหน่ง)", cell: (r) => countText(r.visits) },
  ];
  return (
    <ClinicPanel
      title={`การวินิจฉัยที่พบบ่อย (${formatNumber(c.dx.length)} อันดับ)`}
      period={periodLabel(c.period)}
      note="รหัส ICD-10 ใน ovstdiag ของ visit คลินิกตา ทั้งวินิจฉัยหลักและรอง (ไม่รวมรหัสหัตถการ ICD-9-CM) นับ visit ที่มีรหัสนั้น เรียงตามจำนวน แถวที่ปกปิดอยู่ท้ายตารางเรียงตามรหัส"
    >
      <div className="mt-3">
        {c.dx.length === 0 ? (
          <p className="text-xs text-zinc-600 dark:text-zinc-400">ไม่มีข้อมูลในช่วงที่เลือก</p>
        ) : (
          <ClinicTable<EyeDxRow>
            rowHeader="ICD-10"
            columns={columns}
            rows={c.dx.map((r) => ({
              key: r.code,
              label: (
                <>
                  {r.code}
                  {(r.nameTh || r.nameEn) && <span className={subClass}>{r.nameTh || r.nameEn}</span>}
                  {r.nameTh && r.nameEn && <span className={subClass}>{r.nameEn}</span>}
                </>
              ),
              row: r,
            }))}
            minWidthClass="min-w-full"
          />
        )}
      </div>
    </ClinicPanel>
  );
}

/** Daily / monthly visits of the first diagnoses of the table (same measure). */
export function EyeDxTrendTable({ c }: { c: EyeCounts }) {
  const t = c.dxTrend;
  const rows = t.rows.filter((r) => r.values.some((v) => v !== 0));
  return (
    <ClinicPanel
      title={`แนวโน้มการวินิจฉัย ${formatNumber(t.codes.length)} อันดับแรก (${c.granularity === "day" ? "รายวัน" : "รายเดือน"})`}
      period={periodLabel(c.period)}
      note={`จำนวน visit ที่มีรหัสนั้น (ทุกตำแหน่ง เหมือนตารางด้านบน) แสดงเฉพาะ${unit(c)}ที่มี visit · ${SUPPRESSION_NOTE}`}
    >
      <div className="mt-3 overflow-x-auto">
        {t.codes.length === 0 || rows.length === 0 ? (
          <p className="text-xs text-zinc-600 dark:text-zinc-400">ไม่มีข้อมูลในช่วงที่เลือก</p>
        ) : (
          <table className={`${tableClass} min-w-[36rem]`}>
            <thead className={theadClass}>
              <tr>
                <th scope="col" className={thClass}>{unit(c)}</th>
                {t.codes.map((x) => (
                  <th key={x.code} scope="col" className={thRightClass} title={x.name}>
                    {x.code}
                    {x.name && <span className="block text-xs font-normal opacity-90">{x.name}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className={trClass}>
                  <th scope="row" className={`${tdClass} text-left font-normal`}>{bucketTitle(r.key)}</th>
                  {r.values.map((v, i) => (
                    <td key={t.codes[i].code} className={tdRightClass}>{countText(v)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </ClinicPanel>
  );
}
