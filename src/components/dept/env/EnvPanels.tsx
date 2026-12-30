import { Activity, AlertTriangle, Droplets, Zap } from "lucide-react";
import { ClinicPanel } from "@/components/kpi/clinic/ClinicPanel";
import { ClinicTable, type ClinicColumn } from "@/components/kpi/clinic/ClinicTable";
import { STAT_TONES, StatCard } from "@/components/kpi/clinic/StatCard";
import { ChartCard } from "@/components/kpi/overview/ChartCard";
import { formatNumber } from "@/components/kpi/format";
import { isOutOfRange, normalRangeText, scheduleText } from "@/lib/dept/env-calc";
import { ENV_FORM_LABELS, METERS, PUMPS, QUALITY_SLOTS, WATER_FORMS } from "@/lib/dept/env-types";
import type { EnvWaterView, QualityParamView } from "@/lib/dept/env-view";
import { bucketLabel, bucketTitle } from "../eye/buckets";
import { periodLabel } from "../period";
import { RangeDotChart } from "../RangeDotChart";
import { StackedBars } from "../StackedBars";

/**
 * Public panels of /dept/env (section water). Values only: no staff
 * names, no free text (problems / notes are login only, EnvStaffSection).
 * Every card shows the period it covers.
 */

const num = (n: number | null | undefined) => (n === null || n === undefined ? "-" : formatNumber(n));
const redIf = (cond: boolean) => (cond ? "font-semibold text-red-700 dark:text-red-400" : "");
const noteCls = "mb-2 text-xs text-zinc-600 dark:text-zinc-400";

export function EnvSummaryCards({ v }: { v: EnvWaterView }) {
  const period = periodLabel(v.period);
  const readings = v.quality.reduce((s, q) => s + q.readings, 0);
  const out = v.quality.reduce((s, q) => s + q.outOfRange, 0);
  const pumpHours = PUMPS.reduce((s, p) => s + v.pumps.hours[p.key], 0);
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="ค่าคุณภาพน้ำนอกช่วงปกติ"
        period={period}
        value={`${formatNumber(out)} จาก ${formatNumber(readings)} ค่า`}
        sub={`บันทึกคุณภาพน้ำ ${formatNumber(v.formDays.quality)} จาก ${formatNumber(v.periodDays)} วัน`}
        Icon={AlertTriangle}
        tone={out > 0 ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300" : STAT_TONES.emerald}
      />
      <StatCard
        title="น้ำประปาใช้ (3 มาตร)"
        period={period}
        value={`${formatNumber(v.meters.total)} หน่วย`}
        sub={METERS.map((m) => `${m.label.replace("มาตร ", "")} ${formatNumber(v.meters.totals[m.key])}`).join(" · ")}
        Icon={Droplets}
        tone={STAT_TONES.sky}
      />
      <StatCard
        title="ไฟฟ้าระบบบำบัดน้ำเสีย"
        period={period}
        value={`${formatNumber(v.wastewater.electricity)} หน่วย`}
        sub={`บันทึกระบบบำบัด ${formatNumber(v.wastewater.days)} วัน`}
        Icon={Zap}
        tone={STAT_TONES.amber}
      />
      <StatCard
        title="ชั่วโมงทำงานเครื่องสูบน้ำ"
        period={period}
        value={`${formatNumber(pumpHours)} ชม.`}
        sub={PUMPS.map((p) => `${p.key === "tower" ? "หอถังสูง" : "บาดาล"} ${formatNumber(v.pumps.hours[p.key])}`).join(" · ")}
        Icon={Activity}
        tone={STAT_TONES.violet}
      />
    </div>
  );
}

/** Days with each form (completeness). */
export function EnvCompleteness({ v }: { v: EnvWaterView }) {
  return (
    <p className="text-xs text-zinc-600 dark:text-zinc-400">
      <span className="font-medium text-brand-800 dark:text-brand-200">{periodLabel(v.period)} · </span>
      วันที่มีการบันทึก (จาก {formatNumber(v.periodDays)} วัน):{" "}
      {WATER_FORMS.map((f) => `${ENV_FORM_LABELS[f]} ${formatNumber(v.formDays[f])}`).join(" · ")}
    </p>
  );
}

/** One chart per parameter (month view): readings per day with the normal band. */
function QualityChart({ v, q }: { v: EnvWaterView; q: QualityParamView }) {
  const index = new Map(v.keys.map((k, i) => [k, i]));
  const dots = q.points.flatMap((p) => {
    const i = index.get(p.day);
    return i === undefined ? [] : [{ index: i, series: p.slot, value: p.value, out: p.out }];
  });
  const slots = QUALITY_SLOTS.slice(0, q.param.readingsPerDay);
  const byDay = new Map<string, (number | null)[]>();
  for (const p of q.points) {
    const row = byDay.get(p.day) ?? Array.from({ length: q.param.readingsPerDay }, () => null);
    row[p.slot] = p.value;
    byDay.set(p.day, row);
  }
  const rows = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b));
  const columns: ClinicColumn<(number | null)[]>[] = slots.map((label, i) => ({
    header: label,
    cell: (r) => num(r[i]),
    className: (r) => redIf(isOutOfRange(q.param, r[i] ?? null)),
  }));
  return (
    <ChartCard
      title={`${q.param.label}${q.param.unit ? ` (${q.param.unit})` : ""}`}
      period={periodLabel(v.period)}
      badge={`นอกช่วง ${formatNumber(q.outOfRange)}/${formatNumber(q.readings)}`}
      chart={
        <>
          <p className={noteCls}>
            ช่วงปกติ {normalRangeText(q.param)} · ตรวจ {scheduleText(q.param)}
            {q.param.scheduleDow !== null &&
              ` · มีค่า ${formatNumber(q.daysWithReading)} จาก ${formatNumber(q.expectedDays)} วันตามตาราง`}
          </p>
          <RangeDotChart
            labels={v.keys.map(bucketLabel)}
            titles={v.keys.map(bucketTitle)}
            dots={dots}
            normalMin={q.param.normalMin}
            normalMax={q.param.normalMax}
            seriesLabels={slots}
            ariaLabel={`แผนภูมิ${q.param.label}รายวันเทียบช่วงปกติ`}
          />
        </>
      }
      table={
        rows.length === 0 ? (
          <p className="text-xs text-zinc-600 dark:text-zinc-400">ไม่มีข้อมูลในช่วงนี้</p>
        ) : (
          <ClinicTable
            rowHeader="วันที่"
            columns={columns}
            rows={rows.map(([day, r]) => ({ key: day, label: bucketTitle(day), row: r }))}
            minWidthClass="min-w-[18rem]"
          />
        )
      }
    />
  );
}

export function EnvQualityCharts({ v }: { v: EnvWaterView }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {v.quality.map((q) => (
        <QualityChart key={q.param.code} v={v} q={q} />
      ))}
    </div>
  );
}

/** Summary per parameter (both views). */
export function EnvQualityTable({ v }: { v: EnvWaterView }) {
  const columns: ClinicColumn<QualityParamView>[] = [
    { header: "ช่วงปกติ", cell: (q) => normalRangeText(q.param) },
    { header: "จำนวนค่า", cell: (q) => formatNumber(q.readings) },
    { header: "นอกช่วงปกติ", cell: (q) => formatNumber(q.outOfRange), className: (q) => redIf(q.outOfRange > 0) },
    { header: "ต่ำสุด", cell: (q) => num(q.stats?.min) },
    { header: "สูงสุด", cell: (q) => num(q.stats?.max) },
    { header: "เฉลี่ย", cell: (q) => num(q.stats?.avg) },
    { header: "วันที่มีค่า / ตามตาราง", cell: (q) => `${formatNumber(q.daysWithReading)} / ${formatNumber(q.expectedDays)}` },
  ];
  return (
    <ClinicPanel
      title="สรุปคุณภาพน้ำ"
      period={periodLabel(v.period)}
      note="วัดวันละ 2 ครั้ง (11:00 และ 14:00) ยกเว้น DO วัดครั้งเดียว ตามตาราง จ./พ./ศ. · นอกช่วงปกติ = ต่ำกว่าค่าต่ำสุดหรือสูงกว่าค่าสูงสุดของช่วงปกติ"
    >
      <div className="mt-3">
        <ClinicTable
          rowHeader="พารามิเตอร์"
          columns={columns}
          rows={v.quality.map((q) => ({ key: q.param.code, label: q.param.label, row: q }))}
          minWidthClass="min-w-[44rem]"
        />
      </div>
    </ClinicPanel>
  );
}

/** Year view: out-of-range / readings per parameter per month. */
export function EnvQualityMonthTable({ v }: { v: EnvWaterView }) {
  const columns: ClinicColumn<QualityParamView>[] = v.keys.map((key, i) => ({
    header: bucketLabel(key),
    cell: (q) => (q.buckets[i].readings === 0 ? "-" : `${formatNumber(q.buckets[i].out)}/${formatNumber(q.buckets[i].readings)}`),
    className: (q) => redIf(q.buckets[i].out > 0),
  }));
  return (
    <ClinicPanel
      title="ค่านอกช่วงปกติรายเดือน (นอกช่วง/จำนวนค่า)"
      period={periodLabel(v.period)}
      note="เลือกเดือนด้านบนเพื่อดูกราฟรายวันเทียบช่วงปกติ"
    >
      <div className="mt-3">
        <ClinicTable
          rowHeader="พารามิเตอร์"
          columns={columns}
          rows={v.quality.map((q) => ({ key: q.param.code, label: q.param.label, row: q }))}
          minWidthClass="min-w-[56rem]"
        />
      </div>
    </ClinicPanel>
  );
}

type WwBucket = EnvWaterView["wastewater"]["buckets"][number];

export function EnvWastewaterPanels({ v }: { v: EnvWaterView }) {
  const w = v.wastewater;
  const per = v.granularity === "day" ? "รายวัน" : "รายเดือน";
  const period = periodLabel(v.period);
  const bucketCols: ClinicColumn<WwBucket>[] = [
    { header: "ไฟฟ้า (หน่วย)", cell: (b) => num(b.electricity) },
    { header: "น้ำใช้ (ลบ.ม.)", cell: (b) => num(b.waterUsed) },
    { header: "น้ำเสียเข้าระบบ (ลบ.ม.)", cell: (b) => num(b.wastewaterIn) },
    { header: "ตะกอนส่วนเกิน (ลบ.ม.)", cell: (b) => num(b.sludge) },
  ];
  type Eq = (typeof w.equipment)[number];
  const eqCols: ClinicColumn<Eq>[] = [
    { header: "ปกติ (วัน)", cell: (e) => formatNumber(e.normalDays) },
    { header: "ผิดปกติ (วัน)", cell: (e) => formatNumber(e.abnormalDays), className: (e) => redIf(e.abnormalDays > 0) },
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard
        title={`ปริมาณน้ำเสียเข้าระบบบำบัด${per}`}
        period={period}
        badge={`รวม ${formatNumber(w.wastewaterIn)} ลบ.ม.`}
        chart={
          <>
            <p className={noteCls}>
              น้ำใช้ทุกกิจกรรม {formatNumber(w.waterUsed)} ลบ.ม. · ตะกอนส่วนเกินนำไปกำจัด {formatNumber(w.sludge)} ลบ.ม. ·
              ระบายน้ำทิ้ง {formatNumber(w.dischargeDays)} วัน / ไม่ระบาย {formatNumber(w.noDischargeDays)} วัน
            </p>
            <StackedBars
              labels={v.keys.map(bucketLabel)}
              titles={v.keys.map(bucketTitle)}
              ariaLabel={`แผนภูมิแท่งปริมาณน้ำเสียเข้าระบบบำบัด${per}`}
              series={[
                { label: "น้ำเสียเข้าระบบ (ลบ.ม.)", colorClass: "bg-teal-500/80 dark:bg-teal-500/70", values: w.buckets.map((b) => b.wastewaterIn) },
              ]}
            />
          </>
        }
        table={
          <ClinicTable
            rowHeader={v.granularity === "day" ? "วัน" : "เดือน"}
            columns={bucketCols}
            rows={w.buckets.map((b) => ({ key: b.key, label: bucketTitle(b.key), row: b }))}
            footer={[
              {
                key: "total",
                label: "รวม",
                row: { key: "total", electricity: w.electricity, waterUsed: w.waterUsed, wastewaterIn: w.wastewaterIn, sludge: w.sludge },
              },
            ]}
            minWidthClass="min-w-[36rem]"
          />
        }
      />
      <ClinicPanel
        title="การทำงานของระบบบำบัดน้ำเสีย"
        period={period}
        note={`บันทึก ${formatNumber(w.days)} วัน · มีบันทึกปัญหาอุปสรรค ${formatNumber(w.problemDays)} วัน (รายละเอียดเฉพาะผู้เข้าสู่ระบบ)`}
      >
        <div className="mt-3 space-y-3">
          <ClinicTable
            rowHeader="อุปกรณ์"
            columns={eqCols}
            rows={w.equipment.map((e) => ({ key: e.key, label: e.label, row: e }))}
            minWidthClass="min-w-[20rem]"
          />
          {w.chemicals.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold">สารเคมี/สารชีวภาพที่ใช้</h3>
              <ul className="mt-1 space-y-0.5 text-xs">
                {w.chemicals.map((c) => (
                  <li key={`${c.name}|${c.unit}`}>
                    {c.name}: {formatNumber(c.amount)} {c.unit} ({formatNumber(c.days)} วัน)
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </ClinicPanel>
    </div>
  );
}

const METER_COLORS: Record<string, string> = {
  opd: "bg-sky-500/80 dark:bg-sky-500/70",
  wastewater: "bg-teal-500/80 dark:bg-teal-500/70",
  ward: "bg-violet-500/80 dark:bg-violet-500/70",
};

const FLAG_TEXT = {
  first: "ไม่มีเลขมาตรครั้งก่อน (ไม่นับหน่วย)",
  decrease: "เลขมาตรน้อยกว่าครั้งก่อน (ไม่นับหน่วย ตรวจสอบหรือทำเครื่องหมายมาตรเริ่มใหม่)",
  reset: "มาตรเริ่มใหม่ (นับหน่วยจากเลขมาตร)",
} as const;

type MeterBucket = EnvWaterView["meters"]["buckets"][number];
type PumpBucket = EnvWaterView["pumps"]["buckets"][number];

export function EnvMeterPumpPanels({ v }: { v: EnvWaterView }) {
  const per = v.granularity === "day" ? "รายวัน" : "รายเดือน";
  const period = periodLabel(v.period);
  const unitLabel = v.granularity === "day" ? "วัน" : "เดือน";
  const meterCols: ClinicColumn<MeterBucket>[] = [
    ...METERS.map((m) => ({ header: m.label, cell: (b: MeterBucket) => num(b[m.key]) })),
    { header: "รวม", cell: (b) => num(METERS.reduce((s, m) => s + b[m.key], 0)), className: "font-semibold" },
  ];
  const pumpCols: ClinicColumn<PumpBucket>[] = PUMPS.map((p) => ({ header: `${p.label} (ชม.)`, cell: (b) => num(b[p.key]) }));
  const notes = v.meters.flags.filter((f) => f.flag !== "first" || v.granularity === "day");
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard
        title={`น้ำประปาใช้${per} (หน่วย)`}
        period={period}
        badge={`รวม ${formatNumber(v.meters.total)} หน่วย`}
        chart={
          <>
            <p className={noteCls}>
              หน่วยที่ใช้ = เลขมาตร − เลขมาตรครั้งก่อน นับในวันที่อ่านมาตร (ถ้าเว้นวัน หน่วยรวมของหลายวันอยู่ในวันที่อ่าน)
            </p>
            <StackedBars
              labels={v.keys.map(bucketLabel)}
              titles={v.keys.map(bucketTitle)}
              ariaLabel={`แผนภูมิแท่งน้ำประปาใช้${per} แยกมาตร`}
              series={METERS.map((m) => ({
                label: m.label,
                colorClass: METER_COLORS[m.key],
                values: v.meters.buckets.map((b) => b[m.key]),
              }))}
            />
            {notes.length > 0 && (
              <ul className="mt-2 space-y-0.5 text-xs text-amber-800 dark:text-amber-300">
                {notes.slice(0, 8).map((f) => (
                  <li key={`${f.day}-${f.meter}`}>
                    {bucketTitle(f.day)} {METERS.find((m) => m.key === f.meter)?.label}: {f.flag ? FLAG_TEXT[f.flag] : ""}
                  </li>
                ))}
              </ul>
            )}
          </>
        }
        table={
          <ClinicTable
            rowHeader={unitLabel}
            columns={meterCols}
            rows={v.meters.buckets.map((b) => ({ key: b.key, label: bucketTitle(b.key), row: b }))}
            footer={[{ key: "total", label: "รวม", row: { key: "total", ...v.meters.totals } }]}
            minWidthClass="min-w-[32rem]"
          />
        }
      />
      <ChartCard
        title={`ชั่วโมงทำงานเครื่องสูบน้ำ${per}`}
        period={period}
        badge={PUMPS.map((p) => `${formatNumber(v.pumps.runDays[p.key])} วัน`).join(" / ")}
        chart={
          <>
            <p className={noteCls}>ชั่วโมง = เวลาปิด − เวลาเปิด (ปิดหลังเที่ยงคืนนับต่อเนื่อง) · แท่งซ้อนกัน 2 เครื่อง</p>
            <StackedBars
              labels={v.keys.map(bucketLabel)}
              titles={v.keys.map(bucketTitle)}
              ariaLabel={`แผนภูมิแท่งชั่วโมงทำงานเครื่องสูบน้ำ${per}`}
              format={(n) => formatNumber(Math.round(n * 10) / 10)}
              series={PUMPS.map((p, i) => ({
                label: p.label,
                colorClass: i === 0 ? "bg-sky-500/80 dark:bg-sky-500/70" : "bg-amber-500/80 dark:bg-amber-500/70",
                values: v.pumps.buckets.map((b) => b[p.key]),
              }))}
            />
          </>
        }
        table={
          <ClinicTable
            rowHeader={unitLabel}
            columns={pumpCols}
            rows={v.pumps.buckets.map((b) => ({ key: b.key, label: bucketTitle(b.key), row: b }))}
            footer={[{ key: "total", label: "รวม", row: { key: "total", ...v.pumps.hours } }]}
            minWidthClass="min-w-[28rem]"
          />
        }
      />
      <ClinicPanel title="แรงดันไฟฟ้าเครื่องสูบน้ำ (V)" period={period} note="ต่ำสุด / เฉลี่ย / สูงสุด ของค่าที่บันทึก">
        <div className="mt-3">
          <ClinicTable
            rowHeader="เครื่อง"
            columns={([1, 2, 3] as const).map((phase) => ({
              header: `เฟส ${phase}`,
              cell: (p: (typeof PUMPS)[number]) => {
                const s = v.pumps.voltage.find((x) => x.pump === p.key && x.phase === phase)?.stats;
                return s ? `${formatNumber(s.min)} / ${formatNumber(s.avg)} / ${formatNumber(s.max)}` : "-";
              },
            }))}
            rows={PUMPS.map((p) => ({ key: p.key, label: p.label, row: p }))}
            minWidthClass="min-w-[32rem]"
          />
        </div>
      </ClinicPanel>
    </div>
  );
}
