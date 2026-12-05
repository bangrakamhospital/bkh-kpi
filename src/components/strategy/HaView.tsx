"use client";

import { useMemo, useState } from "react";
import type {
  Cell,
  FiscalYear,
  HaItem,
  StrategyDashboardData,
} from "@/lib/kpi/strategy-types";
import {
  fmtCell,
  fmtTarget,
  haCell,
  hasHaValue,
  parseNum,
  parseTargetLine,
  visibleHaYears,
  yearRange,
} from "@/lib/kpi/strategy-format";
import {
  ExcelDownloadButton,
  type ExcelExport,
} from "@/components/kpi/overview/ExcelDownloadButton";
import { DetailDialog, DetailValueGrid } from "@/components/strategy/DetailDialog";
import { LineChart } from "@/components/strategy/LineChart";
import {
  Card,
  EmptyState,
  SearchField,
  SelectField,
} from "@/components/strategy/ui";

const SPOTLIGHT_QUERIES = [
  { label: "บรรลุ KPI ยุทธศาสตร์ (I-2)", match: "แผนยุทธศาสตร์และเข็มมุ่งระดับองค์กร" },
  { label: "ความพึงพอใจ OPD (I-3)", match: "ความพึงพอใจโดยรวมของผู้ป่วยนอก" },
  { label: "ความผูกพันบุคลากร (I-5)", match: "อัตราความผูกพันของบุคลากร" },
  { label: "ค่า CMI เวชระเบียน (II-5)", match: "อัตราค่า CMI" },
  { label: "เบาหวานคุมน้ำตาล HbA1C < 7% (III-3)", match: "คุมน้ำตาลได้ HbA1C < 7%" },
  { label: "รักษาวัณโรคปอดสำเร็จ (III-3)", match: "รักษาผู้ป่วย TB รายใหม่" },
  { label: "ผู้ป่วยฉุกเฉิน EMS (I-6)", match: "ผู้ป่วยฉุกเฉินที่มาด้วยระบบ EMS" },
  { label: "Unit Cost IPD (IV-87)", match: "Unit cost IPD" },
];

/** "Has a value in the latest HA year" filter; labels name that year. */
function yearFilterOptions(years: readonly FiscalYear[]) {
  const latest = years[years.length - 1];
  return [
    { value: "all", label: years.length ? `แสดงทั้งหมด (${yearRange(years)})` : "แสดงทั้งหมด" },
    ...(latest
      ? [
          { value: "has", label: `เฉพาะที่มีผลปี ${latest} แล้ว` },
          { value: "wait", label: `รอรายงานผลปี ${latest}` },
        ]
      : []),
  ];
}

/** Values of an HA item in `years` ("" = no value). */
function valuesOf(item: HaItem, years: readonly FiscalYear[]): Cell[] {
  return years.map((y) => haCell(item, y));
}

const numberFormat = new Intl.NumberFormat("th-TH");

/** Resolve each spotlight keyword to the first HA item that has numeric data. */
function resolveSpotlights(items: readonly HaItem[], years: readonly FiscalYear[]) {
  return SPOTLIGHT_QUERIES.flatMap((sq) => {
    const found = items.find(
      (item) =>
        item.name.includes(sq.match) &&
        years.some((y) => parseNum(haCell(item, y)) !== null),
    );
    return found ? [{ label: sq.label, idx: found.idx }] : [];
  });
}

/** Normalize mixed decimal vs percent series (e.g. 0.98, 0.97, ..., 98.71). */
function normalizeSeries(values: readonly Cell[]): (number | null)[] {
  const series = values.map(parseNum);
  const nonNull = series.filter((v): v is number => v !== null);
  if (nonNull.some((v) => v > 20) && nonNull.some((v) => v > 0 && v <= 1)) {
    return series.map((v) =>
      v !== null && v > 0 && v <= 1 ? +(v * 100).toFixed(2) : v,
    );
  }
  return series;
}

export function HaView({ data }: { data: StrategyDashboardData }) {
  const { haItems, haSections, partNames } = data;
  /** Visible HA years (last HA_VISIBLE_YEARS, ascending) and the latest one. */
  const years = useMemo(() => visibleHaYears(data), [data]);
  const latestYear = years[years.length - 1] ?? "";
  const yearLabels = years.map((y) => `ปี ${y}`);
  const range = yearRange(years);
  const rangeText = range ? `(พ.ศ. ${range})` : "";
  const spotlights = useMemo(() => resolveSpotlights(haItems, years), [haItems, years]);
  const [part, setPart] = useState("all");
  const [sec, setSec] = useState("all");
  const [yearFilter, setYearFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState<number | null>(
    spotlights[0]?.idx ?? haItems[0]?.idx ?? null,
  );
  const [detail, setDetail] = useState<HaItem | null>(null);

  const sections = useMemo(
    () =>
      haSections.filter((s) => part === "all" || String(s.partIdx) === part),
    [haSections, part],
  );

  const partOptions = useMemo(
    () => [
      { value: "all", label: "ทุกหมวด (Part I – Part IV)" },
      ...partNames.map((name, i) => ({ value: String(i), label: name })),
    ],
    [partNames],
  );

  const secOptions = useMemo(
    () => [
      { value: "all", label: `หมวดย่อยทั้งหมด (${sections.length} หมวด)` },
      ...sections.map((s) => ({ value: String(s.id), label: s.secName })),
    ],
    [sections],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return haItems.filter((item) => {
      if (part !== "all" && String(item.partIdx) !== part) return false;
      if (sec !== "all" && String(item.secId) !== sec) return false;
      if (yearFilter !== "all" && latestYear) {
        const has = hasHaValue(item, latestYear);
        if (yearFilter === "has" && !has) return false;
        if (yearFilter === "wait" && has) return false;
      }
      if (q) {
        const hay = `${item.secName} ${item.name} ${item.target}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [haItems, part, sec, yearFilter, query, latestYear]);

  const selected =
    haItems.find((i) => i.idx === selectedIdx) ?? filtered[0] ?? null;

  const chart = useMemo(() => {
    if (!selected) return null;
    const series = normalizeSeries(valuesOf(selected, years));
    return {
      series,
      dispTarget: fmtTarget(selected.target, series),
      targetLine: parseTargetLine(selected.target, series),
    };
  }, [selected, years]);

  const haExcel: ExcelExport = {
    fileName: `strategy-ha-indicators-${years[0] ?? ""}-${latestYear}`,
    title: `เครื่องชี้วัดคุณภาพมาตรฐาน HA ${rangeText}`.trim(),
    subtitle: `ปี ${range} · แหล่งข้อมูล ไฟล์ HA Part I–IV · ตามตัวกรองที่เลือก (${filtered.length} จาก ${haItems.length} รายการ)`,
    sheetName: "HA Part I-IV",
    columns: [
      { header: "Part" },
      { header: "หมวด / ระบบงาน" },
      { header: "ข้อมูล / ตัวชี้วัด" },
      { header: "เป้าหมาย" },
      ...yearLabels.map((y) => ({ header: y })),
    ],
    rows: filtered.map((item) => [
      item.partName,
      item.secName,
      item.name,
      fmtTarget(item.target, valuesOf(item, years)),
      ...valuesOf(item, years).map((v) => (v === "" ? null : v)),
    ]),
    notes: ["ค่าตามที่บันทึกในไฟล์ต้นฉบับ (บางรายการเป็นสัดส่วน 0–1 บางรายการเป็นร้อยละ) หน่วยตามชื่อตัวชี้วัด"],
  };

  const reset = () => {
    setPart("all");
    setSec("all");
    setYearFilter("all");
    setQuery("");
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-zinc-200 bg-surface p-3 shadow-sm sm:grid-cols-2 lg:grid-cols-4 dark:border-zinc-800">
        <SelectField
          label="หมวดมาตรฐาน HA (Part)"
          value={part}
          onChange={(v) => {
            setPart(v);
            setSec("all");
          }}
          options={partOptions}
        />
        <SelectField
          label="หมวดย่อย / ระบบงาน"
          value={sec}
          onChange={setSec}
          options={secOptions}
        />
        <SelectField
          label={latestYear ? `ความครบถ้วนข้อมูลปี ${latestYear}` : "ความครบถ้วนข้อมูล"}
          value={yearFilter}
          onChange={setYearFilter}
          options={yearFilterOptions(years)}
        />
        <SearchField
          label="ค้นหาเครื่องชี้วัด HA"
          value={query}
          onChange={setQuery}
          placeholder="เช่น Sepsis, Stroke, HbA1C, CMI"
        />
        <div className="sm:col-span-2 lg:col-span-4">
          <button
            type="button"
            onClick={reset}
            className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            ล้างตัวกรอง
          </button>
        </div>
      </div>

      <Card
        title={
          selected ? selected.name : `กราฟวิเคราะห์แนวโน้ม ${years.length} ปี ${rangeText}`.trim()
        }
        subtitle={
          selected
            ? `หมวด: ${selected.secName} (${selected.partName}) • ดับเบิลคลิกที่แถวในตารางเพื่อดูรายละเอียดค่าดิบรายปี`
            : `เลือกตัวชี้วัดสำคัญด้านล่าง หรือคลิกแถวใดก็ได้ในตารางเพื่อพล็อตกราฟ ${years.length} ปี`
        }
        action={
          <span className="rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800 dark:border-brand-800 dark:bg-brand-900/30 dark:text-brand-100">
            เป้าหมาย: {chart ? chart.dispTarget : "-"}
          </span>
        }
      >
        <ul className="mb-3 flex gap-2 overflow-x-auto pb-1">
          {spotlights.map((s) => {
            const active = s.idx === selected?.idx;
            return (
              <li key={s.idx} className="shrink-0">
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedIdx(s.idx)}
                  className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                    active
                      ? "border-brand-600 bg-brand-600 text-white"
                      : "border-brand-200 bg-brand-50 text-brand-800 hover:bg-brand-100 dark:border-brand-800 dark:bg-brand-900/30 dark:text-brand-100"
                  }`}
                >
                  {s.label}
                </button>
              </li>
            );
          })}
        </ul>

        {chart && (
          <LineChart
            labels={yearLabels}
            series={[
              {
                label: `ผลการดำเนินงาน ${rangeText}`.trim(),
                color: "#0f766e",
                data: chart.series,
                fill: true,
              },
              ...(chart.targetLine !== null
                ? [
                    {
                      label: `เกณฑ์เป้าหมาย (${chart.dispTarget})`,
                      color: "#d97706",
                      data: yearLabels.map(() => chart.targetLine),
                      dashed: true,
                    },
                  ]
                : []),
            ]}
          />
        )}
      </Card>

      <Card
        title={`ตารางเครื่องชี้วัดคุณภาพมาตรฐาน HA โรงพยาบาลบางระกำ ${rangeText}`.trim()}
        subtitle={`คลิกที่แถวเพื่อดูกราฟแนวโน้ม ${years.length} ปีด้านบน ดับเบิลคลิกเพื่อดูค่ารายปี`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {filtered.length > 0 && <ExcelDownloadButton data={haExcel} />}
            <span className="rounded-full border border-zinc-300 px-3 py-1 text-xs tabular-nums dark:border-zinc-700">
              แสดง {numberFormat.format(filtered.length)} จาก{" "}
              {numberFormat.format(haItems.length)} รายการ
            </span>
          </div>
        }
      >
        {filtered.length === 0 ? (
          <EmptyState
            title="ไม่พบเครื่องชี้วัด HA ที่ตรงกับตัวกรอง"
            hint="ลองเลือกหมวดมาตรฐานอื่น หรือล้างตัวกรองเพื่อดูข้อมูลทั้งหมด"
          />
        ) : (
          <div className="max-h-[70vh] overflow-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="sticky top-0 bg-zinc-100 dark:bg-zinc-800">
                <tr>
                  <th className="px-2 py-2 font-medium">หมวด / ระบบงาน</th>
                  <th className="px-2 py-2 font-medium">ข้อมูล / ตัวชี้วัด</th>
                  <th className="px-2 py-2 font-medium">เป้าหมาย</th>
                  {yearLabels.map((y) => (
                    <th key={y} className="px-2 py-2 text-right font-medium">
                      {y}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => {
                  const isSel = item.idx === selected?.idx;
                  return (
                    <tr
                      key={item.idx}
                      tabIndex={0}
                      aria-selected={isSel}
                      onClick={() => setSelectedIdx(item.idx)}
                      onDoubleClick={() => setDetail(item)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") setDetail(item);
                        if (e.key === " ") {
                          e.preventDefault();
                          setSelectedIdx(item.idx);
                        }
                      }}
                      className={`cursor-pointer border-t border-zinc-200 align-top dark:border-zinc-800 ${
                        isSel
                          ? "bg-brand-50 dark:bg-brand-900/30"
                          : "hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                      }`}
                    >
                      <td className="px-2 py-2">
                        <div className="font-bold text-brand-700 dark:text-brand-100">
                          {item.partName.split(":")[0]}
                        </div>
                        <div className="text-zinc-600 dark:text-zinc-400">
                          {item.secName.length > 38
                            ? `${item.secName.slice(0, 38)}…`
                            : item.secName}
                        </div>
                      </td>
                      <td className="px-2 py-2 font-bold">{item.name}</td>
                      <td className="px-2 py-2">
                        {fmtTarget(item.target, valuesOf(item, years))}
                      </td>
                      {valuesOf(item, years).map((v, i) => (
                        <td
                          key={years[i]}
                          className={`px-2 py-2 text-right tabular-nums ${
                            i === years.length - 1 ? "font-bold" : ""
                          }`}
                        >
                          {fmtCell(v)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <DetailDialog
        open={detail !== null}
        onClose={() => setDetail(null)}
        badge={detail ? `${detail.partName.split(":")[0]} • ${detail.secName}` : ""}
        title={detail?.name ?? ""}
        meta={
          detail
            ? `${detail.partName} | เป้าหมาย: ${fmtTarget(detail.target, valuesOf(detail, years))}`
            : ""
        }
      >
        {detail && (
          <DetailValueGrid
            items={years.map((y) => ({ label: `ปี ${y}`, value: fmtCell(haCell(detail, y)) }))}
          />
        )}
      </DetailDialog>
    </div>
  );
}
