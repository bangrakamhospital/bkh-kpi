"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Info } from "lucide-react";
import type { Kpi, StrategyDashboardData } from "@/lib/kpi/strategy-types";
import { fmtCell, fmtTarget } from "@/lib/kpi/strategy-format";
import { ExcelDownloadButton, type ExcelExport } from "@/components/kpi/overview/ExcelDownloadButton";
import { StackedColumnChart } from "./BarCharts";
import { KpiDetailDialog } from "./DetailDialog";
import { LineChart, type LineChartSeries } from "./LineChart";
import { executiveInsights, HA_STRATEGY_TARGET } from "./strategy-insights";
import {
  Card,
  clickableRowClass,
  CodeChip,
  primaryButtonClass,
  RichText,
  StatCard,
  StatusBadge,
  tableClass,
  tdClass,
  tdRightClass,
  thCenterClass,
  theadClass,
  thClass,
  thRightClass,
} from "./ui";

const pctFormat = new Intl.NumberFormat("th-TH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const goodClass = "font-semibold text-emerald-700 dark:text-emerald-300";
const badClass = "font-semibold text-red-700 dark:text-red-300";

export function ExecutiveView({
  data,
  onSelectStrategy,
  onShowAllKpi,
}: {
  data: StrategyDashboardData;
  /** Jump to the KPI tab (year 2569) filtered to this strategy. */
  onSelectStrategy: (groupIdx: number) => void;
  /** Jump to the KPI tab. */
  onShowAllKpi: () => void;
}) {
  const { kpi2569 } = data;
  const [detail, setDetail] = useState<Kpi | null>(null);

  const insights = useMemo(() => executiveInsights(data), [data]);
  const { all69, all68, strategies, failed69, haTotal, ha69Count, finance, trend } = insights;
  const failByStrategy = strategies.map((s) => `${s.idx + 1} (${s.fail})`).join(", ");
  const passUp = all69.pct >= all68.pct;
  const failDown = all69.fail <= all68.fail;

  const trendSeries: LineChartSeries[] = [
    {
      label: "ร้อยละ KPI ยุทธศาสตร์บรรลุเป้าหมาย (รายงาน HA I-2)",
      color: "#0f766e",
      data: trend.haReported,
      fill: true,
    },
    {
      label: "นับรายข้อจริงจากไฟล์ KPI (ปี 68–69)",
      color: "#0284c7",
      data: trend.counted,
      dashed: true,
    },
    {
      label: `เกณฑ์เป้าหมาย HA (> ${HA_STRATEGY_TARGET}%)`,
      color: "#d97706",
      data: trend.labels.map(() => HA_STRATEGY_TARGET),
      dashed: true,
    },
  ];
  const trendValues = [...trend.haReported, ...trend.counted].filter((v): v is number => v !== null);
  const trendMin = Math.min(40, Math.floor(Math.min(...trendValues, 40) / 10) * 10);

  const financeMeta = [
    finance.level68 &&
      (finance.trend === "better"
        ? `▲ ดีขึ้นจาก${finance.level68} (ปี 2568)`
        : finance.trend === "worse"
          ? `▼ แย่ลงจาก${finance.level68} (ปี 2568)`
          : `คงที่ ${finance.level68} (ปี 2568)`),
    finance.nwc,
  ]
    .filter(Boolean)
    .join(" • ");
  const qualityMeta = [finance.satisfaction, finance.smartHospital].filter(Boolean).join(" • ");

  const SOURCE = "แหล่งข้อมูล ไฟล์ KPI ยุทธศาสตร์ รพ. (ติดตามรายไตรมาส)";
  const strategyExcel: ExcelExport = {
    fileName: "strategy-by-strategy-2569",
    title: "ผลการดำเนินงานตาม 4 ยุทธศาสตร์ ปี 2569",
    subtitle: `ปี 2569 · ${SOURCE}`,
    sheetName: "ตามยุทธศาสตร์",
    columns: [
      { header: "ยุทธศาสตร์" },
      { header: "ตัวชี้วัดทั้งหมด (ข้อ)", format: "int" },
      { header: "ผ่าน (ข้อ)", format: "int" },
      { header: "ไม่ผ่าน (ข้อ)", format: "int" },
      { header: "ร้อยละที่ผ่าน", format: "pct" },
    ],
    rows: strategies.map((s) => [s.name, s.total, s.pass, s.fail, s.pct]),
    footer: [["รวม", all69.total, all69.pass, all69.fail, all69.pct]],
    notes: [`${insights.passNote.replace(/\*$/, "")} ส่วนนี้นับรายข้อจริง`],
  };
  const trendExcel: ExcelExport = {
    fileName: "strategy-trend-2565-2569",
    title: "แนวโน้มการบรรลุตัวชี้วัดระดับองค์กร 5 ปี (พ.ศ. 2565–2569)",
    subtitle: "อ้างอิงข้อมูล HA หมวด I-2 กลยุทธ์ (เป้าหมาย > 80%) เชื่อมโยงผลงานปี 2568–2569",
    sheetName: "แนวโน้ม 5 ปี",
    columns: [
      { header: "ปี" },
      ...trendSeries.map((t) => ({ header: t.label, format: "pct" as const })),
    ],
    rows: trend.labels.map((label, i) => [label, ...trendSeries.map((t) => t.data[i])]),
  };
  const watchlistExcel: ExcelExport = {
    fileName: "strategy-watchlist-2569",
    title: `ตัวชี้วัดยุทธศาสตร์ปี 2569 ที่ยังไม่ผ่านเกณฑ์ (${failed69.length} รายการ)`,
    subtitle: `ปี 2569 · ${SOURCE}`,
    sheetName: "Watchlist",
    columns: [
      { header: "รหัส" },
      { header: "ตัวชี้วัดองค์กร" },
      { header: "ยุทธศาสตร์" },
      { header: "เป้าหมาย" },
      { header: "Q1" },
      { header: "Q2" },
      { header: "Q3" },
      { header: "Q4 / ล่าสุด" },
      { header: "สรุปผล" },
      { header: "ผู้รับผิดชอบ" },
    ],
    rows: failed69.map((k) => [
      k.code,
      k.name,
      k.groupShort,
      fmtTarget(k.target, k.q),
      ...k.q.map((v) => (v === "" ? null : v)),
      k.status === 1 ? "ผ่าน" : "ไม่ผ่าน",
      k.owner,
    ]),
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          tone="pass"
          label="อัตราบรรลุ KPI ยุทธศาสตร์ ปี 2569"
          value={`${pctFormat.format(all69.pct)}%`}
          unit={`(${all69.pass} / ${all69.total} ข้อ)`}
          meta={
            <>
              <p className={passUp ? goodClass : badClass}>
                {passUp ? "▲ เพิ่มขึ้น" : "▼ ลดลง"}จากปี 2568 ({pctFormat.format(all68.pct)}%)
              </p>
              <p>{insights.passNote}</p>
            </>
          }
        />
        <StatCard
          tone="fail"
          label="KPI ยุทธศาสตร์ที่ต้องเร่งรัด (ไม่ผ่าน ปี 69)"
          value={all69.fail}
          unit="ตัวชี้วัด"
          meta={
            <>
              <p className={failDown ? goodClass : badClass}>
                {failDown ? "▼ ลดลง" : "▲ เพิ่มขึ้น"}จาก {all68.fail} ข้อในปี 2568
              </p>
              <p>
                {all69.fail ? `กระจายในยุทธศาสตร์ที่ ${failByStrategy}` : "ไม่มีรายการไม่ผ่านเกณฑ์"}
              </p>
            </>
          }
        />
        <StatCard
          tone="info"
          label="คลังข้อมูลตัวชี้วัดมาตรฐาน HA (Part I–IV)"
          value={haTotal}
          unit="รายการ"
          meta={
            <>
              <p className="font-semibold">บันทึกข้อมูลปี 2569 แล้ว {ha69Count} รายการ</p>
              <p>ครอบคลุมแนวโน้ม 5 ปี (พ.ศ. 2565–2569)</p>
            </>
          }
        />
        <StatCard
          label="ความมั่นคงทางการเงิน & คุณภาพบริการ (ปี 69)"
          value={finance.level69 ?? "—"}
          unit="วิกฤตการเงิน"
          meta={
            financeMeta || qualityMeta ? (
              <>
                {financeMeta && (
                  <p
                    className={
                      finance.trend === "worse"
                        ? badClass
                        : finance.trend === "better"
                          ? goodClass
                          : "font-semibold"
                    }
                  >
                    {financeMeta}
                  </p>
                )}
                {qualityMeta && <p>{qualityMeta}</p>}
              </>
            ) : undefined
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card
          title="ผลการดำเนินงานตาม 4 ยุทธศาสตร์โรงพยาบาลบางระกำ (ปี 2569)"
          subtitle="คลิกที่แถบยุทธศาสตร์ด้านล่างเพื่อเจาะลึกตัวชี้วัดรายยุทธศาสตร์"
          action={<ExcelDownloadButton data={strategyExcel} />}
        >
          <StackedColumnChart
            ariaLabel="กราฟจำนวนตัวชี้วัดที่ผ่านและไม่ผ่านเกณฑ์ แยกตาม 4 ยุทธศาสตร์ ปี 2569"
            yTitle="จำนวนตัวชี้วัด (ข้อ)"
            columns={strategies.map((s) => ({
              label: s.chartLabel,
              pass: s.pass,
              fail: s.fail,
              title: `${s.name}: รวม ${s.total} ข้อ (บรรลุ ${s.pct.toFixed(1)}%)`,
            }))}
          />
          <ul className="mt-4 space-y-2">
            {strategies.map((s) => (
              <li key={s.idx}>
                <button
                  type="button"
                  onClick={() => onSelectStrategy(s.idx)}
                  title={`คลิกเพื่อดูตัวชี้วัดใน${s.name}`}
                  className="w-full rounded-lg border border-zinc-200 p-2 text-left hover:border-brand-300 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:border-zinc-800 dark:hover:bg-brand-900/30"
                >
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="min-w-0 text-xs font-semibold">{s.name}</span>
                    <span className="shrink-0 text-xs tabular-nums">
                      <span className="text-emerald-700 dark:text-emerald-300">ผ่าน {s.pass}</span>
                      {" / "}
                      <span className="text-red-700 dark:text-red-300">ไม่ผ่าน {s.fail}</span>
                      {` (${s.pct.toFixed(1)}%)`}
                    </span>
                  </span>
                  <span className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
                    <span
                      className="h-full bg-emerald-600"
                      style={{ width: `${s.total ? (s.pass / s.total) * 100 : 0}%` }}
                    />
                    <span
                      className="h-full bg-red-600"
                      style={{ width: `${s.total ? (s.fail / s.total) * 100 : 0}%` }}
                    />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card
          title="แนวโน้มการบรรลุตัวชี้วัดระดับองค์กร 5 ปี (พ.ศ. 2565–2569)"
          subtitle="อ้างอิงข้อมูล HA หมวด I-2 กลยุทธ์ (เป้าหมาย > 80%) เชื่อมโยงผลงานปี 2568–2569"
          action={<ExcelDownloadButton data={trendExcel} />}
        >
          <LineChart
            labels={trend.labels}
            series={trendSeries}
            yMin={trendMin}
            yMax={105}
            yFormat={(v) => `${v}%`}
          />
          <div className="mt-4 flex gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs leading-5 text-sky-950 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
            <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              <strong>ข้อสังเกตเชิงยุทธศาสตร์เพื่อการขับเคลื่อนด้วยข้อมูล:</strong>{" "}
              <RichText segments={trend.note} />
              {!trend.haItemFound && (
                <> (ไม่พบตัวชี้วัด HA หมวด I-2 &quot;แผนยุทธศาสตร์และเข็มมุ่งระดับองค์กร&quot; ในข้อมูลชุดนี้)</>
              )}
            </p>
          </div>
        </Card>
      </div>

      <Card
        title={`รายการเฝ้าระวังเร่งด่วน (Action Watchlist): ตัวชี้วัดยุทธศาสตร์ปี 2569 ที่ยังไม่ผ่านเกณฑ์ (${failed69.length} รายการ)`}
        subtitle="คลิกที่แถวรายการเพื่อดูกราฟแนวโน้มรายไตรมาส (Q1–Q4) และรายละเอียดการติดตาม"
        action={
          <div className="flex flex-wrap items-center gap-2">
            {failed69.length > 0 && <ExcelDownloadButton data={watchlistExcel} />}
            <button type="button" onClick={onShowAllKpi} className={primaryButtonClass}>
              ดู KPI ยุทธศาสตร์ทั้งหมด ({kpi2569.length} ข้อ)
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        }
      >
        <div className="-mx-4 overflow-x-auto">
          <table className={`${tableClass} min-w-[56rem]`}>
            <thead className={theadClass}>
              <tr>
                <th scope="col" className={thClass}>รหัส</th>
                <th scope="col" className={thClass}>ตัวชี้วัดองค์กร</th>
                <th scope="col" className={thClass}>ยุทธศาสตร์</th>
                <th scope="col" className={thClass}>เป้าหมาย</th>
                <th scope="col" className={thRightClass}>Q1</th>
                <th scope="col" className={thRightClass}>Q2</th>
                <th scope="col" className={thRightClass}>Q3</th>
                <th scope="col" className={thRightClass}>Q4 / ล่าสุด</th>
                <th scope="col" className={thCenterClass}>สรุปผล</th>
                <th scope="col" className={thClass}>ผู้รับผิดชอบ</th>
              </tr>
            </thead>
            <tbody>
              {failed69.length === 0 && (
                <tr>
                  <td colSpan={10} className={`${tdClass} py-6 text-center font-semibold text-emerald-700 dark:text-emerald-300`}>
                    ผ่านเกณฑ์ครบทุกตัวชี้วัดในปีงบประมาณ 2569
                  </td>
                </tr>
              )}
              {failed69.map((k) => (
                <tr
                  key={k.idx}
                  tabIndex={0}
                  onClick={() => setDetail(k)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setDetail(k);
                    }
                  }}
                  className={clickableRowClass}
                >
                  <td className={tdClass}><CodeChip>{k.code}</CodeChip></td>
                  <td className={`${tdClass} font-semibold`}>{k.name}</td>
                  <td className={`${tdClass} whitespace-nowrap`}>{k.groupShort}</td>
                  <td className={tdClass}>{fmtTarget(k.target, k.q)}</td>
                  {k.q.map((v, i) => (
                    <td key={i} className={`${tdRightClass} ${i === 3 ? "font-bold" : ""}`}>
                      {fmtCell(v)}
                    </td>
                  ))}
                  <td className={`${tdClass} text-center`}><StatusBadge status={k.status} /></td>
                  <td className={tdClass}>{k.owner}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <KpiDetailDialog kpi={detail} year="2569" onClose={() => setDetail(null)} />
    </div>
  );
}
