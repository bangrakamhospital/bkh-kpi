import { Biohazard, ClipboardCheck, FlaskConical, Recycle, Trash2, Truck } from "lucide-react";
import { ClinicPanel } from "@/components/kpi/clinic/ClinicPanel";
import { ClinicTable, type ClinicColumn } from "@/components/kpi/clinic/ClinicTable";
import { STAT_TONES, StatCard } from "@/components/kpi/clinic/StatCard";
import { ChartCard } from "@/components/kpi/overview/ChartCard";
import { formatNumber } from "@/components/kpi/format";
import {
  SITE_TYPE_LABELS,
  SPLIT_PARTS,
  WASTE_FORM_LABELS,
  WASTE_UNIT_LABELS,
  type WasteUnit,
} from "@/lib/dept/env-waste-types";
import { bucketGap, type EnvWasteView, type HazardTotal, type UnitTotal, type WasteBucket } from "@/lib/dept/env-waste-view";
import { bucketLabel, bucketTitle } from "../eye/buckets";
import { periodLabel } from "../period";
import { StackedBars } from "../StackedBars";

/**
 * Public panels of the waste section of /dept/env. Aggregates only: no
 * staff names, no slip numbers / contractor / baht, no names of the
 * external sites (totals per site type). Those are in
 * EnvWasteStaffSection (approved login). Every card shows its period.
 */

const kg = (n: number) => `${formatNumber(n)} กก.`;
const noteCls = "mb-2 text-xs text-zinc-600 dark:text-zinc-400";
const redIf = (cond: boolean) => (cond ? "font-semibold text-red-700 dark:text-red-400" : "");
export const unitText = (u: WasteUnit | string) => (u in WASTE_UNIT_LABELS ? WASTE_UNIT_LABELS[u as WasteUnit] : u || "-");

/** "+1.5 กก. (+3.2%)" / "-" ; positive = more disposed than weighed. */
export function gapText(gapKg: number | null, gapPct: number | null): string {
  if (gapKg === null) return "-";
  const sign = gapKg > 0 ? "+" : "";
  return `${sign}${formatNumber(gapKg)} กก.${gapPct !== null ? ` (${sign}${formatNumber(gapPct)}%)` : ""}`;
}

export function EnvWasteSummaryCards({ v }: { v: EnvWasteView }) {
  const period = periodLabel(v.period);
  const counted = v.hazard.items.filter((h) => h.unit !== "kg" && h.amount > 0);
  const splitKg = SPLIT_PARTS.reduce((s, p) => s + v.infectious.parts[p.key], 0);
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <StatCard
        title="ขยะทั่วไป"
        period={period}
        value={kg(v.general.kg)}
        sub={`เช้า ${formatNumber(v.general.morning)} · บ่าย ${formatNumber(v.general.afternoon)} กก. · เฉลี่ย ${
          v.general.avgPerDay === null ? "-" : formatNumber(v.general.avgPerDay)
        } กก./วัน`}
        Icon={Trash2}
        tone={STAT_TONES.sky}
      />
      <StatCard
        title="ขยะติดเชื้อในโรงพยาบาล"
        period={period}
        value={kg(v.infectious.hospitalKg)}
        sub={
          splitKg > 0
            ? `ชั่งแยก: ${SPLIT_PARTS.map((p) => `${p.label} ${formatNumber(v.infectious.parts[p.key])}`).join(" · ")} กก.`
            : `บันทึก ${formatNumber(v.formDays.infectious)} วัน`
        }
        Icon={Biohazard}
        tone="bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
      />
      <StatCard
        title="ขยะติดเชื้อจาก รพ.สต./คลินิก"
        period={period}
        value={kg(v.infectious.externalKg)}
        sub={`เก็บวันอังคาร บันทึก ${formatNumber(v.collectionDaysRecorded)} จาก ${formatNumber(v.collectionDays)} วัน`}
        Icon={Recycle}
        tone={STAT_TONES.violet}
      />
      <StatCard
        title="ส่งกำจัดขยะติดเชื้อ"
        period={period}
        value={kg(v.disposal.kg)}
        sub={`${formatNumber(v.disposal.count)} ครั้ง · ส่วนต่างเทียบที่ชั่ง ${gapText(v.disposal.gapKg, v.disposal.gapPct)}`}
        Icon={Truck}
        tone={STAT_TONES.amber}
      />
      <StatCard
        title="ขยะอันตราย"
        period={period}
        value={kg(v.hazard.kgTotal)}
        sub={
          counted.length > 0
            ? counted.map((h) => `${h.label} ${formatNumber(h.amount)} ${unitText(h.unit)}`).join(" · ")
            : `บันทึก ${formatNumber(v.hazard.days)} วัน (รวมเฉพาะรายการที่ชั่งเป็น กก.)`
        }
        Icon={FlaskConical}
        tone={STAT_TONES.emerald}
      />
      <StatCard
        title="ความครบถ้วนการบันทึก"
        period={period}
        value={`${formatNumber(v.formDays.general)} / ${formatNumber(v.periodDays)} วัน`}
        sub={`${WASTE_FORM_LABELS.general} · ${WASTE_FORM_LABELS.infectious} ${formatNumber(v.formDays.infectious)} วัน · ${
          WASTE_FORM_LABELS.hazard
        } ${formatNumber(v.formDays.hazard)} วัน`}
        Icon={ClipboardCheck}
        tone={STAT_TONES.sky}
      />
    </div>
  );
}

export function EnvWasteCharts({ v }: { v: EnvWasteView }) {
  const per = v.granularity === "day" ? "รายวัน" : "รายเดือน";
  const period = periodLabel(v.period);
  const rowHeader = v.granularity === "day" ? "วัน" : "เดือน";
  const labels = v.keys.map(bucketLabel);
  const titles = v.keys.map(bucketTitle);
  const generalCols: ClinicColumn<WasteBucket>[] = [
    { header: "เช้า (กก.)", cell: (b) => formatNumber(b.generalMorning) },
    { header: "บ่าย (กก.)", cell: (b) => formatNumber(b.generalAfternoon) },
    { header: "รวม (กก.)", cell: (b) => formatNumber(Math.round((b.generalMorning + b.generalAfternoon) * 1000) / 1000), className: "font-semibold" },
  ];
  const infCols: ClinicColumn<WasteBucket>[] = [
    { header: "ในโรงพยาบาล (กก.)", cell: (b) => formatNumber(b.infectiousHospital) },
    { header: "รพ.สต./คลินิก (กก.)", cell: (b) => formatNumber(b.infectiousExternal) },
    { header: "ส่งกำจัด (กก.)", cell: (b) => formatNumber(b.disposed) },
    ...(v.granularity === "month"
      ? [
          {
            header: "ส่วนต่าง (ส่ง − ชั่ง)",
            cell: (b: WasteBucket) => {
              const g = bucketGap(b);
              return gapText(g.gapKg, g.gapPct);
            },
          },
        ]
      : []),
  ];
  const total: WasteBucket = {
    key: "total",
    generalMorning: v.general.morning,
    generalAfternoon: v.general.afternoon,
    infectiousHospital: v.infectious.hospitalKg,
    infectiousExternal: v.infectious.externalKg,
    hazardKg: v.hazard.kgTotal,
    disposed: v.disposal.kg,
    disposals: v.disposal.count,
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard
        title={`ขยะทั่วไป${per} (กก.)`}
        period={period}
        badge={`รวม ${kg(v.general.kg)}`}
        chart={
          <>
            <p className={noteCls}>ชั่งรอบเช้าและรอบบ่าย · ช่องว่าง = ไม่ได้ชั่ง (ไม่นับเป็น 0)</p>
            <StackedBars
              labels={labels}
              titles={titles}
              ariaLabel={`แผนภูมิแท่งขยะทั่วไป${per} แยกรอบเช้าและบ่าย`}
              series={[
                { label: "เช้า", colorClass: "bg-sky-500/80 dark:bg-sky-500/70", values: v.buckets.map((b) => b.generalMorning) },
                { label: "บ่าย", colorClass: "bg-amber-500/80 dark:bg-amber-500/70", values: v.buckets.map((b) => b.generalAfternoon) },
              ]}
            />
          </>
        }
        table={
          <ClinicTable
            rowHeader={rowHeader}
            columns={generalCols}
            rows={v.buckets.map((b) => ({ key: b.key, label: bucketTitle(b.key), row: b }))}
            footer={[{ key: "total", label: "รวม", row: total }]}
            minWidthClass="min-w-[24rem]"
          />
        }
      />
      <ChartCard
        title={`ขยะติดเชื้อ${per} (กก.)`}
        period={period}
        badge={`ชั่ง ${kg(v.infectious.weighedKg)} · ส่งกำจัด ${kg(v.disposal.kg)}`}
        chart={
          <>
            <p className={noteCls}>
              แท่งซ้อน = น้ำหนักที่ชั่ง (ในโรงพยาบาล + เก็บจาก รพ.สต./คลินิก) · ส่งกำจัดตามทะเบียนส่งขยะติดเชื้อไปกำจัด
            </p>
            <StackedBars
              labels={labels}
              titles={titles}
              ariaLabel={`แผนภูมิแท่งขยะติดเชื้อ${per} แยกในโรงพยาบาลและจากหน่วยบริการภายนอก`}
              series={[
                { label: "ในโรงพยาบาล", colorClass: "bg-red-500/80 dark:bg-red-500/70", values: v.buckets.map((b) => b.infectiousHospital) },
                { label: "รพ.สต./คลินิก", colorClass: "bg-violet-500/80 dark:bg-violet-500/70", values: v.buckets.map((b) => b.infectiousExternal) },
              ]}
            />
          </>
        }
        table={
          <ClinicTable
            rowHeader={rowHeader}
            columns={infCols}
            rows={v.buckets.map((b) => ({ key: b.key, label: bucketTitle(b.key), row: b }))}
            footer={[{ key: "total", label: "รวม", row: total }]}
            minWidthClass="min-w-[30rem]"
          />
        }
      />
    </div>
  );
}

export function EnvWasteTables({ v }: { v: EnvWasteView }) {
  const period = periodLabel(v.period);
  const unitCols: ClinicColumn<UnitTotal>[] = [
    ...SPLIT_PARTS.map((p) => ({
      header: `${p.label} (กก.)`,
      cell: (u: UnitTotal) => (u.item.split ? formatNumber(u.parts[p.key]) : "-"),
    })),
    { header: "รวม (กก.)", cell: (u) => formatNumber(u.kg), className: "font-semibold" },
    { header: "วันที่บันทึก", cell: (u) => formatNumber(u.days) },
  ];
  const hazardCols: ClinicColumn<HazardTotal>[] = [
    { header: "ปริมาณ", cell: (h) => formatNumber(h.amount) },
    { header: "หน่วย", cell: (h) => unitText(h.unit) },
    { header: "วันที่บันทึก", cell: (h) => formatNumber(h.days) },
  ];
  const d = v.disposal;
  type Row = { label: string; value: string; red?: boolean };
  const disposalRows: Row[] = [
    { label: "ขยะติดเชื้อที่ชั่งในโรงพยาบาล", value: kg(v.infectious.hospitalKg) },
    { label: "ขยะติดเชื้อที่เก็บจาก รพ.สต./คลินิก", value: kg(v.infectious.externalKg) },
    { label: "รวมน้ำหนักที่ชั่ง", value: kg(v.infectious.weighedKg) },
    { label: `ส่งกำจัด (${formatNumber(d.count)} ครั้ง)`, value: kg(d.kg) },
    { label: "ส่วนต่าง (ส่งกำจัด − ชั่ง)", value: gapText(d.gapKg, d.gapPct), red: d.gapPct !== null && Math.abs(d.gapPct) > 10 },
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ClinicPanel
        title="ขยะติดเชื้อแยกหน่วยงาน"
        period={period}
        note="หน่วยงานที่ชั่งแยก เนื้อ / เข็ม / แก้ว แสดงแต่ละส่วน หน่วยงานอื่นชั่งรวม"
      >
        <div className="mt-3">
          <ClinicTable
            rowHeader="หน่วยงาน"
            columns={unitCols}
            rows={v.infectious.units.map((u) => ({
              key: u.item.code,
              label: u.item.active ? u.item.label : `${u.item.label} (ปิดใช้งาน)`,
              row: u,
            }))}
            minWidthClass="min-w-[32rem]"
          />
        </div>
      </ClinicPanel>
      <div className="space-y-4">
        <ClinicPanel
          title="ส่งกำจัดเทียบน้ำหนักที่ชั่ง"
          period={period}
          note="ส่วนต่างบวก = ส่งกำจัดมากกว่าที่ชั่ง (ตัวแดงเมื่อต่างเกิน 10%) · รอบส่งกำจัดอาจไม่ตรงกับวันที่ชั่ง เทียบเป็นรายเดือนจะแม่นกว่า"
        >
          <dl className="mt-3 divide-y divide-zinc-100 text-xs dark:divide-zinc-800">
            {disposalRows.map((r) => (
              <div key={r.label} className="flex justify-between gap-3 py-1.5">
                <dt>{r.label}</dt>
                <dd className={`tabular-nums ${redIf(r.red ?? false)}`}>{r.value}</dd>
              </div>
            ))}
          </dl>
        </ClinicPanel>
        <ClinicPanel
          title="ขยะติดเชื้อจาก รพ.สต./คลินิก ตามประเภท"
          period={period}
          note="รายชื่อหน่วยบริการแต่ละแห่งแสดงเฉพาะผู้เข้าสู่ระบบ"
        >
          {v.infectious.siteTypes.length === 0 ? (
            <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">ไม่มีข้อมูลในช่วงนี้</p>
          ) : (
            <dl className="mt-3 divide-y divide-zinc-100 text-xs dark:divide-zinc-800">
              {v.infectious.siteTypes.map((t) => (
                <div key={t.type} className="flex justify-between gap-3 py-1.5">
                  <dt>{SITE_TYPE_LABELS[t.type]}</dt>
                  <dd className="tabular-nums">{kg(t.kg)}</dd>
                </div>
              ))}
            </dl>
          )}
        </ClinicPanel>
      </div>
      <ClinicPanel title="ขยะอันตราย" period={period} note="กก. / ชิ้น / หลอด ตามแบบฟอร์ม รวมเป็น กก. เฉพาะรายการที่ชั่ง">
        <div className="mt-3">
          <ClinicTable
            rowHeader="รายการ"
            columns={hazardCols}
            rows={v.hazard.items.map((h, i) => ({
              key: h.item ? h.item.code : `extra-${i}`,
              label: h.item ? (h.item.active ? h.label : `${h.label} (ปิดใช้งาน)`) : `${h.label} (เพิ่มเติม)`,
              row: h,
            }))}
            minWidthClass="min-w-[24rem]"
          />
        </div>
      </ClinicPanel>
      {v.offDayCollections.length > 0 && (
        <ClinicPanel title="บันทึกเก็บขยะ รพ.สต./คลินิก นอกวันอังคาร" period={period}>
          <p className="mt-3 text-xs text-amber-800 dark:text-amber-300">
            {v.offDayCollections.map(bucketTitle).join(", ")} (นับรวมตามปกติ โปรดตรวจสอบว่าวันที่ถูกต้อง)
          </p>
        </ClinicPanel>
      )}
    </div>
  );
}
