"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Info } from "lucide-react";
import type { Kpi, StrategyDashboardData } from "@/lib/kpi/strategy-types";
import { fmtCell, fmtTarget, shortYear, yearRange } from "@/lib/kpi/strategy-format";
import { ExcelDownloadButton, type ExcelExport } from "@/components/kpi/overview/ExcelDownloadButton";
import { StackedColumnChart } from "./BarCharts";
import { KpiDetailDialog } from "./DetailDialog";
import { LineChart, type LineChartSeries } from "./LineChart";
import { executiveInsights, HA_STRATEGY_TARGET, type ExecutiveInsights } from "./strategy-insights";
import {
  Card,
  clickableRowClass,
  CodeChip,
  EmptyState,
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

/**
 * Executive overview of the latest KPI fiscal year (L), compared with the
 * previous one (P) when it exists. Years come from the data.
 */
export function ExecutiveView({
  data,
  onSelectStrategy,
  onShowAllKpi,
}: {
  data: StrategyDashboardData;
  /** Jump to the KPI tab (latest KPI year) filtered to this strategy. */
  onSelectStrategy: (groupIdx: number) => void;
  /** Jump to the KPI tab. */
  onShowAllKpi: () => void;
}) {
  const insights = useMemo(() => executiveInsights(data), [data]);
  if (!insights) {
    return (
      <Card title="ภาพรวมผู้บริหาร">
        <EmptyState
          title="ยังไม่มีข้อมูล KPI ยุทธศาสตร์ในระบบ"
          hint="ผู้ดูแลระบบนำเข้าไฟล์ผลงาน KPI ได้จากปุ่ม “นำเข้าไฟล์อัปเดตข้อมูล” ด้านบน (ชื่อชีตต้องระบุปี เช่น “ผลงาน ปี 2570”) • ข้อมูลมาตรฐาน HA ดูได้ที่แท็บมาตรฐาน HA"
        />
      </Card>
    );
  }
  return (
    <ExecutiveContent
      insights={insights}
      onSelectStrategy={onSelectStrategy}
      onShowAllKpi={onShowAllKpi}
    />
  );
}

function ExecutiveContent({
  insights,
  onSelectStrategy,
  onShowAllKpi,
}: {
  insights: ExecutiveInsights;
  onSelectStrategy: (groupIdx: number) => void;
  onShowAllKpi: () => void;
}) {
  const [detail, setDetail] = useState<Kpi | null>(null);
  const {
    latest,
    previous,
    latestStats: all,
    previousStats: prev,
    strategies,
    failed,
    haTotal,
    haLatestYear,
    haLatestCount,
    haVisibleYears,
    finance,
    trend,
  } = insights;
  const L = latest.year;
  const P = previous?.year ?? null;
  const groupWord = latest.format === "goal" ? "เป้าประสงค์" : "ยุทธศาสตร์";
  const failByStrategy = strategies.map((s) => `${s.idx + 1} (${s.fail})`).join(", ");
  const passUp = prev ? all.pct >= prev.pct : true;
  const failDown = prev ? all.fail <= prev.fail : true;

  const trendRange = yearRange(trend.years);
  const countedYears = trend.countedYears.length ? trend.countedYears : [L];
  const trendTitle = `แนวโน้มการบรรลุตัวชี้วัดระดับองค์กร ${trend.years.length} ปี (พ.ศ. ${trendRange})`;
  const trendSubtitle = `อ้างอิงข้อมูล HA หมวด I-2 กลยุทธ์ (เป้าหมาย > ${HA_STRATEGY_TARGET}%) เชื่อมโยงผลงานปี ${yearRange(countedYears)}`;

  const trendSeries: LineChartSeries[] = [
    {
      label: "ร้อยละ KPI ยุทธศาสตร์บรรลุเป้าหมาย (รายงาน HA I-2)",
      color: "#0f766e",
      data: trend.haReported,
      fill: true,
    },
    {
      label: `นับรายข้อจริงจากไฟล์ KPI (ปี ${yearRange(countedYears.map(shortYear))})`,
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
    finance.levelPrevious &&
      P &&
      (finance.trend === "better"
        ? `▲ ดีขึ้นจาก${finance.levelPrevious} (ปี ${P})`
        : finance.trend === "worse"
          ? `▼ แย่ลงจาก${finance.levelPrevious} (ปี ${P})`
          : `คงที่ ${finance.levelPrevious} (ปี ${P})`),
    finance.nwc,
  ]
    .filter(Boolean)
    .join(" • ");
  const qualityMeta = [finance.satisfaction, finance.smartHospital].filter(Boolean).join(" • ");

  const strategyTitle = `ผลการดำเนินงานตาม ${strategies.length} ${groupWord}`;
  const SOURCE = "แหล่งข้อมูล ไฟล์ KPI ยุทธศาสตร์ รพ. (ติดตามรายไตรมาส)";
  const strategyExcel: ExcelExport = {
    fileName: `strategy-by-strategy-${L}`,
    title: `${strategyTitle} ปี ${L}`,
    subtitle: `ปี ${L} · ${SOURCE}`,
    sheetName: `ตาม${groupWord}`,
    columns: [
      { header: groupWord },
      { header: "ตัวชี้วัดทั้งหมด (ข้อ)", format: "int" },
      { header: "ผ่าน (ข้อ)", format: "int" },
      { header: "ไม่ผ่าน (ข้อ)", format: "int" },
      { header: "ร้อยละที่ผ่าน", format: "pct" },
    ],
    rows: strategies.map((s) => [s.name, s.total, s.pass, s.fail, s.pct]),
    footer: [["รวม", all.total, all.pass, all.fail, all.pct]],
    notes: [`${insights.passNote.replace(/\*$/, "")} ส่วนนี้นับรายข้อจริง`],
  };
  const trendExcel: ExcelExport = {
    fileName: `strategy-trend-${trend.years[0] ?? L}-${trend.years[trend.years.length - 1] ?? L}`,
    title: trendTitle,
    subtitle: trendSubtitle,
    sheetName: `แนวโน้ม ${trend.years.length} ปี`,
    columns: [
      { header: "ปี" },
      ...trendSeries.map((t) => ({ header: t.label, format: "pct" as const })),
    ],
    rows: trend.labels.map((label, i) => [label, ...trendSeries.map((t) => t.data[i])]),
  };
  const watchlistTitle = `ตัวชี้วัดยุทธศาสตร์ปี ${L} ที่ยังไม่ผ่านเกณฑ์ (${failed.length} รายการ)`;
  const watchlistExcel: ExcelExport = {
    fileName: `strategy-watchlist-${L}`,
    title: watchlistTitle,
    subtitle: `ปี ${L} · ${SOURCE}`,
    sheetName: "Watchlist",
    columns: [
      { header: "รหัส" },
      { header: "ตัวชี้วัดองค์กร" },
      { header: groupWord },
      { header: "เป้าหมาย" },
      { header: "Q1" },
      { header: "Q2" },
      { header: "Q3" },
      { header: "Q4 / ล่าสุด" },
      { header: "สรุปผล" },
      { header: "ผู้รับผิดชอบ" },
    ],
    rows: failed.map((k) => [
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
          label={`อัตราบรรลุ KPI ยุทธศาสตร์ ปี ${L}`}
          value={`${pctFormat.format(all.pct)}%`}
          unit={`(${all.pass} / ${all.total} ข้อ)`}
          meta={
            <>
              {prev && P && (
                <p className={passUp ? goodClass : badClass}>
                  {passUp ? "▲ เพิ่มขึ้น" : "▼ ลดลง"}จากปี {P} ({pctFormat.format(prev.pct)}%)
                </p>
              )}
              <p>{insights.passNote}</p>
            </>
          }
        />
        <StatCard
          tone="fail"
          label={`KPI ยุทธศาสตร์ที่ต้องเร่งรัด (ไม่ผ่าน ปี ${shortYear(L)})`}
          value={all.fail}
          unit="ตัวชี้วัด"
          meta={
            <>
              {prev && P && (
                <p className={failDown ? goodClass : badClass}>
                  {failDown ? "▼ ลดลง" : "▲ เพิ่มขึ้น"}จาก {prev.fail} ข้อในปี {P}
                </p>
              )}
              <p>
                {all.fail ? `กระจายใน${groupWord}ที่ ${failByStrategy}` : "ไม่มีรายการไม่ผ่านเกณฑ์"}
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
            haLatestYear ? (
              <>
                <p className="font-semibold">
                  บันทึกข้อมูลปี {haLatestYear} แล้ว {haLatestCount} รายการ
                </p>
                <p>
                  ครอบคลุมแนวโน้ม {haVisibleYears.length} ปี (พ.ศ. {yearRange(haVisibleYears)})
                </p>
              </>
            ) : (
              <p>ยังไม่มีข้อมูลรายปี</p>
            )
          }
        />
        <StatCard
          label={`ความมั่นคงทางการเงิน & คุณภาพบริการ (ปี ${shortYear(L)})`}
          value={finance.levelLatest ?? "—"}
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
          title={`${strategyTitle}โรงพยาบาลบางระกำ (ปี ${L})`}
          subtitle={`คลิกที่แถบ${groupWord}ด้านล่างเพื่อเจาะลึกตัวชี้วัดราย${groupWord}`}
          action={<ExcelDownloadButton data={strategyExcel} />}
        >
          <StackedColumnChart
            ariaLabel={`กราฟจำนวนตัวชี้วัดที่ผ่านและไม่ผ่านเกณฑ์ แยกตาม ${strategies.length} ${groupWord} ปี ${L}`}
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
          title={trendTitle}
          subtitle={trendSubtitle}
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
        title={`รายการเฝ้าระวังเร่งด่วน (Action Watchlist): ${watchlistTitle}`}
        subtitle="คลิกที่แถวรายการเพื่อดูกราฟแนวโน้มรายไตรมาส (Q1–Q4) และรายละเอียดการติดตาม"
        action={
          <div className="flex flex-wrap items-center gap-2">
            {failed.length > 0 && <ExcelDownloadButton data={watchlistExcel} />}
            <button type="button" onClick={onShowAllKpi} className={primaryButtonClass}>
              ดู KPI ยุทธศาสตร์ทั้งหมด ({latest.kpis.length} ข้อ)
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
                <th scope="col" className={thClass}>{groupWord}</th>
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
              {failed.length === 0 && (
                <tr>
                  <td colSpan={10} className={`${tdClass} py-6 text-center font-semibold text-emerald-700 dark:text-emerald-300`}>
                    ผ่านเกณฑ์ครบทุกตัวชี้วัดในปีงบประมาณ {L}
                  </td>
                </tr>
              )}
              {failed.map((k) => (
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

      <KpiDetailDialog kpi={detail} year={L} onClose={() => setDetail(null)} />
    </div>
  );
}
