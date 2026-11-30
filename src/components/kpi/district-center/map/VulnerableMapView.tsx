"use client";

import { useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Accessibility, BedDouble, Clock, House, TriangleAlert, Users } from "lucide-react";
import {
  DISTRICT_CODE,
  DISTRICT_TAMBONS,
  HDC_MIN_FISCAL_YEAR,
} from "@/lib/kpi/district-areas";
import type {
  VulnerableArea,
  VulnerableCode,
  VulnerableCoverage,
  VulnerableSummary,
  VulnerableVillageRow,
} from "@/lib/kpi/district-vulnerable-items";
import { FiscalYearBar } from "../../clinic/FiscalYearBar";
import { StatCard, STAT_TONES } from "../../clinic/StatCard";
import { formatThaiDate } from "../../format";
import {
  ExcelDownloadButton,
  type ExcelCell,
  type ExcelExport,
} from "../../overview/ExcelDownloadButton";
import {
  footClass,
  mutedClass,
  subClass,
  tableClass,
  tdClass,
  tdRightClass,
  theadClass,
  thClass,
  thRightClass,
  trClass,
} from "../../overview/table-styles";
import { TambonMap } from "./TambonMap";
import {
  countExcel,
  countText,
  NO_DATA,
  PARTIAL,
  rateExcel,
  rateText,
  targetExcel,
  targetText,
  type MapMode,
} from "./vulnerable-format";

const BASE_PATH = "/district/center/map";
const STALE_DAYS = 30;
const OLD_REGISTRY_DAYS = 365;

const sectionClass =
  "min-w-0 rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm dark:border-zinc-800";
const noticeClass =
  "flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200";

const CARD: Record<VulnerableCode, { Icon: LucideIcon; tone: string }> = {
  ADL_HOME: { Icon: House, tone: STAT_TONES.sky },
  ADL_BED: { Icon: BedDouble, tone: STAT_TONES.violet },
  DISABLED: { Icon: Accessibility, tone: STAT_TONES.amber },
  TOTAL: { Icon: Users, tone: STAT_TONES.emerald },
};

const isoDays = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

const segmentClass = (on: boolean) =>
  `rounded-lg px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50 ${
    on
      ? "bg-brand-700 text-white"
      : "border border-zinc-300 hover:bg-brand-50 dark:border-zinc-700 dark:hover:bg-brand-900/40"
  }`;

/** Count, "บางส่วน" mark and rate of one tambon (or the district). */
function AreaValue({ area }: { area: VulnerableArea | undefined }) {
  return (
    <>
      {countText(area)}
      {area?.coverage === "partial" && <span className={subClass}>{PARTIAL}</span>}
      {area && area.rate !== null && <span className={subClass}>{rateText(area)}</span>}
    </>
  );
}

export function VulnerableMapView({
  summary,
  maxYear,
}: {
  summary: VulnerableSummary;
  maxYear: number;
}) {
  const { indicators, areas, villageRows: rowData, villages, unitDataAsOf, dataAsOf } = summary;
  const [code, setCode] = useState<VulnerableCode>(
    indicators.find((i) => !i.error)?.code ?? "ADL_HOME",
  );
  const [modeRaw, setMode] = useState<MapMode>("count");
  const [tambon, setTambon] = useState("");

  const areaMap = useMemo(() => {
    const m = new Map<VulnerableCode, Map<string, VulnerableArea>>();
    for (const a of areas) {
      const inner = m.get(a.code) ?? new Map<string, VulnerableArea>();
      inner.set(a.areaCode, a);
      m.set(a.code, inner);
    }
    return m;
  }, [areas]);
  const rowMap = useMemo(() => new Map(rowData.map((r) => [r.key, r])), [rowData]);
  const areaOf = (c: VulnerableCode, areaCode: string) => areaMap.get(c)?.get(areaCode);
  const rowOf = (key: string): VulnerableVillageRow | undefined => rowMap.get(key);

  const indicator = indicators.find((i) => i.code === code) ?? indicators[0];
  const tambonAreas = areaMap.get(code) ?? new Map<string, VulnerableArea>();
  // A rate map needs at least one tambon whose rate can be compared.
  const rateAvailable = [...tambonAreas.values()].some(
    (a) => a.areaCode !== DISTRICT_CODE && a.rate !== null,
  );
  const mode: MapMode = rateAvailable ? modeRaw : "count";

  const tambonName = DISTRICT_TAMBONS.find((t) => t.code === tambon)?.name ?? "";
  const villageRows = useMemo(
    () =>
      villages
        .filter((v) => v.tambon === tambon)
        .sort((a, b) => Number(a.moo) - Number(b.moo) || a.hospcode.localeCompare(b.hospcode)),
    [villages, tambon],
  );

  // Population and assessed people are the targets of these two groups.
  const areaRow = (areaCode: string) => ({
    assessed: areaOf("ADL_HOME", areaCode),
    residents: areaOf("DISABLED", areaCode) ?? areaOf("TOTAL", areaCode),
  });
  const figure = (
    failed: boolean,
    done: number | null | undefined,
    coverage: VulnerableCoverage | undefined,
  ) => (failed || done === undefined || !coverage ? undefined : { done, coverage });
  const adlFailed = !areaOf("ADL_HOME", DISTRICT_CODE);
  const disabledFailed = !areaOf("DISABLED", DISTRICT_CODE);
  const assessedFigure = (key: string) =>
    figure(adlFailed, rowOf(key)?.assessed, rowOf(key)?.adlCoverage);
  const disabledFigure = (key: string) =>
    figure(disabledFailed, rowOf(key)?.disabled, rowOf(key)?.disabledCoverage);
  const assessedText = (a: VulnerableArea | undefined) =>
    a?.coverage === "none" ? NO_DATA : targetText(a?.target);
  const assessedExcel = (a: VulnerableArea | undefined) =>
    a?.coverage === "none" ? NO_DATA : targetExcel(a?.target);

  const asOf = isoDays(dataAsOf);
  const staleUnits = (unitDataAsOf ?? []).filter(
    (u) => u.lastDate === null || asOf - isoDays(u.lastDate) > STALE_DAYS,
  );
  const oldRegistries = summary.disabilityUpdates.filter(
    (u) => u.lastDate === null || asOf - isoDays(u.lastDate) > OLD_REGISTRY_DAYS,
  );
  const unitList = (units: { hospName: string; lastDate: string | null }[], empty: string) =>
    units
      .map((u) => `${u.hospName} (${u.lastDate ? formatThaiDate(u.lastDate) : empty})`)
      .join(", ");
  const reportingNames = (c: VulnerableCode) => {
    const n = summary.reportingUnits[c].length;
    return `${n} หน่วย`;
  };

  // Excel: exactly what the tables show (suppressed on the server already).
  const excelBase = {
    subtitle: `ปีงบประมาณ ${summary.fiscalYear} · ข้อมูล ณ วันที่ ${formatThaiDate(dataAsOf)} · แหล่งข้อมูล HDC อำเภอบางระกำ`,
    notes: [...summary.warnings, ...indicators.map((i) => `${i.name}: ${i.condition}`)],
  };
  const tambonExcelRow = (label: string, areaCode: string): ExcelCell[] => {
    const { assessed, residents } = areaRow(areaCode);
    return [
      label,
      assessedExcel(assessed),
      targetExcel(residents?.target),
      ...indicators.flatMap((i): ExcelCell[] => {
        const a = areaOf(i.code, areaCode);
        return [countExcel(a), rateExcel(a), a?.coverage === "partial" ? PARTIAL : ""];
      }),
    ];
  };
  const tambonExcel: ExcelExport = {
    ...excelBase,
    fileName: `district-vulnerable-tambon-fy${summary.fiscalYear}`,
    title: "กลุ่มเปราะบางรายตำบล อำเภอบางระกำ",
    sheetName: "รายตำบล",
    columns: [
      { header: "ตำบล" },
      { header: "ผู้สูงอายุที่มีผล ADL", format: "int" },
      { header: "ประชากร", format: "int" },
      ...indicators.flatMap((i): ExcelExport["columns"] => [
        { header: `${i.name} (คน)`, format: "int" },
        { header: `${i.name} (ร้อยละ)`, format: "pct" },
        { header: `${i.name} (ความครบถ้วน)` },
      ]),
    ],
    rows: DISTRICT_TAMBONS.map((t) => tambonExcelRow(`ต.${t.name}`, t.code)),
    footer: [tambonExcelRow("ทั้งอำเภอ", DISTRICT_CODE)],
  };
  const villageExcel: ExcelExport = {
    ...excelBase,
    fileName: `district-vulnerable-village-${tambon}-fy${summary.fiscalYear}`,
    title: `กลุ่มเปราะบางรายหมู่และหน่วยบริการ ต.${tambonName}`,
    sheetName: "รายหมู่",
    columns: [
      { header: "หมู่" },
      { header: "หน่วยบริการ" },
      { header: "ผู้สูงอายุที่มีผล ADL", format: "int" },
      { header: "ประชากร", format: "int" },
      { header: "ผู้พิการ (คน)", format: "int" },
    ],
    rows: villageRows.map((v) => [
      `หมู่ ${v.moo}`,
      `${v.hospcode} ${v.hospName}`,
      countExcel(assessedFigure(v.key)),
      targetExcel(rowOf(v.key)?.residents),
      countExcel(disabledFigure(v.key)),
    ]),
  };

  return (
    <div className="space-y-4">
      <FiscalYearBar
        fiscalYear={summary.fiscalYear}
        periodStart={summary.periodStart}
        periodEnd={summary.periodEnd}
        closed={summary.closed}
        basePath={BASE_PATH}
        minYear={HDC_MIN_FISCAL_YEAR}
        maxYear={maxYear}
      />

      <section aria-label="ข้อจำกัดของข้อมูล" className={noticeClass}>
        <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="space-y-1">
          <p className="inline-flex items-center gap-1 font-semibold">
            <Clock aria-hidden="true" className="h-3.5 w-3.5" />
            ข้อมูล HDC ณ วันที่ {formatThaiDate(dataAsOf)}
          </p>
          <ul className="list-disc space-y-1 pl-4">
            {summary.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
            <li>
              หน่วยที่ส่งข้อมูล: ผล ADL {reportingNames("ADL_HOME")} · แฟ้ม DISABILITY{" "}
              {reportingNames("DISABLED")}
            </li>
            {unitDataAsOf === null && <li>ตรวจสอบวันที่ส่งข้อมูลล่าสุดของหน่วยบริการไม่ได้</li>}
            {staleUnits.length > 0 && (
              <li>
                หน่วยที่ข้อมูลบริการล่าสุดเก่ากว่า {STALE_DAYS} วัน:{" "}
                {unitList(staleUnits, "ยังไม่มีข้อมูลในปีงบฯ นี้")}
              </li>
            )}
            {oldRegistries.length > 0 && (
              <li>
                ทะเบียนผู้พิการที่ไม่ได้ปรับปรุงเกิน 1 ปี:{" "}
                {unitList(oldRegistries, "ไม่ทราบวันที่")}
              </li>
            )}
          </ul>
        </div>
      </section>

      <section
        aria-label="ยอดรวมทั้งอำเภอ"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {indicators.map((i) => {
          const a = areaOf(i.code, DISTRICT_CODE);
          const sub = i.error
            ? i.error
            : [
                a && a.rate !== null ? rateText(a) : null,
                a?.coverage === "partial" ? PARTIAL : null,
                i.code === "ADL_HOME" || i.code === "ADL_BED"
                  ? `จากผู้มีผล ADL ${assessedText(a)} คน`
                  : "ทั้งอำเภอ (คน)",
              ]
                .filter(Boolean)
                .join(" · ");
          return (
            <StatCard
              key={i.code}
              title={i.name}
              value={countText(a)}
              sub={sub}
              Icon={CARD[i.code].Icon}
              tone={CARD[i.code].tone}
            />
          );
        })}
      </section>

      <section className={sectionClass}>
        <h2 className="text-base font-semibold">แผนที่รายตำบล: {indicator.name}</h2>
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
          <div role="group" aria-label="เลือกกลุ่ม" className="flex flex-wrap gap-2">
            {indicators.map((i) => (
              <button
                key={i.code}
                type="button"
                aria-pressed={i.code === code}
                disabled={Boolean(i.error)}
                title={i.error}
                onClick={() => setCode(i.code)}
                className={segmentClass(i.code === code)}
              >
                {i.name}
              </button>
            ))}
          </div>
          <div role="group" aria-label="เลือกหน่วยแสดงผล" className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={mode === "count"}
              onClick={() => setMode("count")}
              className={segmentClass(mode === "count")}
            >
              จำนวน (คน)
            </button>
            <button
              type="button"
              aria-pressed={mode === "rate"}
              disabled={!rateAvailable}
              onClick={() => setMode("rate")}
              className={segmentClass(mode === "rate")}
            >
              อัตรา (ร้อยละ)
            </button>
          </div>
        </div>
        <p className={`mt-2 text-xs ${mutedClass}`}>
          {indicator.condition}
          {indicator.caveat ? ` · ${indicator.caveat}` : ""}
          {(code === "DISABLED" || code === "TOTAL") &&
            " · คำนวณอัตราเฉพาะตำบลที่ทุกหน่วยส่งข้อมูลครบ"}
        </p>
        <div className="mt-4">
          {indicator.error ? (
            <p role="alert" className="text-sm text-red-800 dark:text-red-300">
              {indicator.error}
            </p>
          ) : (
            <TambonMap
              indicator={indicator}
              areas={tambonAreas}
              mode={mode}
              selected={tambon}
              onSelect={setTambon}
            />
          )}
        </div>
      </section>

      <section className={sectionClass} aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">
            {tambon ? `รายหมู่และหน่วยบริการ ต.${tambonName}` : "รายหมู่และหน่วยบริการ"}
          </h2>
          {tambon && <ExcelDownloadButton data={villageExcel} />}
        </div>
        {tambon ? (
          <>
            <div className="mt-3 overflow-x-auto">
              <table className={tableClass}>
                <caption className="sr-only">กลุ่มเปราะบางรายหมู่ ต.{tambonName}</caption>
                <thead className={theadClass}>
                  <tr>
                    <th scope="col" className={thClass}>หมู่</th>
                    <th scope="col" className={thClass}>หน่วยบริการ</th>
                    <th scope="col" className={thRightClass}>ผู้สูงอายุที่มีผล ADL</th>
                    <th scope="col" className={thRightClass}>ประชากร</th>
                    <th scope="col" className={thRightClass}>ผู้พิการ</th>
                  </tr>
                </thead>
                <tbody>
                  {villageRows.map((v) => (
                    <tr key={v.key} className={trClass}>
                      <th scope="row" className={`${tdClass} text-left font-medium`}>หมู่ {v.moo}</th>
                      <td className={tdClass}>{v.hospcode} {v.hospName}</td>
                      <td className={tdRightClass}>{countText(assessedFigure(v.key))}</td>
                      <td className={tdRightClass}>{targetText(rowOf(v.key)?.residents)}</td>
                      <td className={tdRightClass}>{countText(disabledFigure(v.key))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={`mt-2 text-xs ${mutedClass}`}>
              ไม่แสดงผู้สูงอายุติดบ้าน ติดเตียง และยอดรวม (ไม่นับซ้ำ) รายหมู่
              เพราะอาจใช้คำนวณหาจำนวนที่ปกปิดได้ ผู้พิการแสดงเฉพาะตำบลที่ไม่มีช่องใดต้องปกปิด
            </p>
          </>
        ) : (
          <p className={`mt-2 text-sm ${mutedClass}`}>
            เลือกตำบลบนแผนที่หรือในตารางด้านล่างเพื่อดูรายละเอียด
          </p>
        )}
      </section>

      <section className={sectionClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">เปรียบเทียบรายตำบล</h2>
          <ExcelDownloadButton data={tambonExcel} />
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className={tableClass}>
            <caption className="sr-only">กลุ่มเปราะบางรายตำบล (ข้อมูลเดียวกับแผนที่)</caption>
            <thead className={theadClass}>
              <tr>
                <th scope="col" className={thClass}>ตำบล</th>
                <th scope="col" className={thRightClass}>ผู้สูงอายุที่มีผล ADL</th>
                <th scope="col" className={thRightClass}>ประชากร</th>
                {indicators.map((i) => (
                  <th key={i.code} scope="col" className={thRightClass}>{i.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DISTRICT_TAMBONS.map((t) => {
                const { assessed, residents } = areaRow(t.code);
                return (
                  <tr
                    key={t.code}
                    className={`${trClass} ${t.code === tambon ? "bg-brand-50 dark:bg-brand-900/40" : ""}`}
                  >
                    <th scope="row" className={`${tdClass} text-left font-medium`}>
                      <button
                        type="button"
                        aria-pressed={t.code === tambon}
                        onClick={() => setTambon(t.code)}
                        className="text-brand-700 underline focus-visible:outline-2 focus-visible:outline-brand-600 dark:text-brand-300"
                      >
                        ต.{t.name}
                      </button>
                    </th>
                    <td className={tdRightClass}>{assessedText(assessed)}</td>
                    <td className={tdRightClass}>{targetText(residents?.target)}</td>
                    {indicators.map((i) => (
                      <td key={i.code} className={tdRightClass}>
                        <AreaValue area={areaOf(i.code, t.code)} />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className={footClass}>
                <th scope="row" className={`${tdClass} text-left`}>ทั้งอำเภอ</th>
                <td className={tdRightClass}>{assessedText(areaRow(DISTRICT_CODE).assessed)}</td>
                <td className={tdRightClass}>
                  {targetText(areaRow(DISTRICT_CODE).residents?.target)}
                </td>
                {indicators.map((i) => (
                  <td key={i.code} className={tdRightClass}>
                    <AreaValue area={areaOf(i.code, DISTRICT_CODE)} />
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
