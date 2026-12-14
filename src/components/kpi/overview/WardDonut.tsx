import type { OverviewRange, WardOccupancy } from "@/lib/kpi/overview-types";
import { formatNumber } from "../format";
import { BedBoardLink } from "./BedBoardLink";
import { ExcelDownloadButton } from "./ExcelDownloadButton";
import { periodFileSuffix, periodSubtitle } from "./export-utils";
import {
  footClass,
  tableClass,
  tdClass,
  tdRightClass,
  theadClass,
  thClass,
  thRightClass,
  trClass,
} from "./table-styles";

const PALETTE = [
  "#2563eb", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6",
  "#06b6d4", "#ec4899", "#84cc16", "#f97316", "#64748b",
];

const RADIUS = 15.915; // circumference ~= 100 so dash lengths are percentages
const pct1 = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const avg1 = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 1 });
const round1 = (v: number) => Math.round(v * 10) / 10;

const FORMULA_NOTE =
  "อัตราครองเตียง = วันนอนรวม × 100 ÷ (จำนวนเตียง × จำนวนวัน) · วันนอนนับตามวันที่อยู่ในหอจริง (รวมการย้ายหอ) · รับและจำหน่ายวันเดียวกันนับ 1 วัน · ไม่รวม Home ward";
const NEWBORN_NOTE =
  "ทารกแรกเกิดที่อยู่กับแม่ไม่คิดเตียง (ใช้เตียงร่วมกับแม่) · คิดเตียงเฉพาะเด็กป่วยที่ admit";
/** "10:35" (Asia/Bangkok) */
const timeFmt = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Ward order of the bed table on port 84; other wards follow in their data order. */
const WARD_ORDER = [
  "ตึกชาย",
  "ตึกหญิง",
  "ตึกแม่และเด็ก",
  "ตึกสูติกรรม(LR)",
  "Ward ตา",
  "มินิธัญญารักษ์",
  "Ward แพทย์แผนไทย",
];
const normName = (name: string) => name.replace(/\s+/g, "").toLowerCase();
const wardRank = (name: string): number => {
  const i = WARD_ORDER.findIndex((n) => normName(n) === normName(name));
  return i < 0 ? WARD_ORDER.length : i;
};

/** Same thresholds and colours as the occupancy badge on port 84. */
function occupancyBadgeClass(pct: number): string {
  if (pct >= 100) return "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200";
  if (pct >= 80) return "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200";
  return "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200";
}

function OccupancyBadge({ pct }: { pct: number | null }) {
  if (pct === null) return <>-</>;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${occupancyBadgeClass(pct)}`}
    >
      {pct1.format(pct)}%
    </span>
  );
}

/** Inclusive day count of an ISO date range. */
function dayCount(from: string, to: string): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  return Math.max(Math.round(ms / 86_400_000) + 1, 1);
}

export function WardDonut({
  wards: wardsRaw,
  range,
  asOf,
}: {
  wards: WardOccupancy[];
  range: OverviewRange;
  /** HOSxP read time of a range with today (refreshed every 5 min), else null */
  asOf: string | null;
}) {
  const wards = wardsRaw
    .map((w, i) => ({ w, i }))
    .sort((a, b) => wardRank(a.w.name) - wardRank(b.w.name) || a.i - b.i)
    .map((x) => x.w);
  const days = dayCount(range.from, range.to);
  const asOfText = asOf ? `ข้อมูล ณ ${timeFmt.format(new Date(asOf))} น.` : null;
  const multiDay = days > 1;
  const occ = (w: { patientDays: number; beds: number }) =>
    w.beds > 0 ? (w.patientDays / (w.beds * days)) * 100 : null;

  const totalDays = wards.reduce((s, w) => s + w.patientDays, 0);
  const totalPatients = wards.reduce((s, w) => s + w.patients, 0);
  const totalBeds = wards.reduce((s, w) => s + w.beds, 0);
  const avgCensus = totalDays / days;
  // Beds in use: one day = people in bed now; range = average per day (patient-days / days).
  const inUse = (w: { patients: number; patientDays: number }) =>
    multiDay ? round1(w.patientDays / days) : w.patients;
  const free = (w: { beds: number; patients: number; patientDays: number }) =>
    w.beds > 0 ? Math.max(round1(w.beds - inUse(w)), 0) : null;
  const totalInUse = multiDay ? round1(avgCensus) : totalPatients;
  const totalFree = totalBeds > 0 ? Math.max(round1(totalBeds - totalInUse), 0) : null;
  const fmtCount = (v: number) => (multiDay ? avg1.format(v) : formatNumber(v));
  const inUseHeader = multiDay ? "เตียงคนนอน (เฉลี่ย/วัน)" : "เตียงคนนอน";
  const freeHeader = multiDay ? "เตียงว่าง (เฉลี่ย/วัน)" : "เตียงว่าง";
  const totalOcc = totalBeds > 0 ? (totalDays / (totalBeds * days)) * 100 : null;
  const countFormat = multiDay ? "pct" : "int";
  const hasNewbornRow = wards.some((w) => w.newbornsRoomingIn > 0);

  const shares = wards.map((w) => (totalDays > 0 ? (w.patientDays / totalDays) * 100 : 0));
  const segments = wards.map((w, i) => ({
    w,
    share: shares[i],
    offset: shares.slice(0, i).reduce((s, v) => s + v, 0),
    color: PALETTE[i % PALETTE.length],
  }));

  const centerLabel = multiDay ? "เฉลี่ยคน/วัน" : "คนนอนอยู่";
  const colCount = 5;

  return (
    <section
      aria-label="ผู้ป่วยในตามหอผู้ป่วย"
      className="rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm dark:border-zinc-800"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-base font-semibold">ผู้ป่วยในตามหอผู้ป่วย</h2>
        <div className="flex flex-wrap items-center gap-2">
          {asOfText && (
            <span className="text-xs text-zinc-600 dark:text-zinc-400" title="อัปเดตจาก HOSxP ทุก 5 นาที">
              {asOfText}
            </span>
          )}
          <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800 dark:bg-brand-900 dark:text-brand-100">
            {formatNumber(wards.length)} หอ · {formatNumber(days)} วัน
          </span>
          <BedBoardLink />
          <ExcelDownloadButton
            data={{
              fileName: `ผู้ป่วยในตามหอผู้ป่วย_${periodFileSuffix(range)}`,
              title: "ผู้ป่วยในตามหอผู้ป่วย",
              sheetName: "หอผู้ป่วย",
              subtitle: `${periodSubtitle(range)} (${formatNumber(days)} วัน)${asOfText ? ` · ${asOfText}` : ""}`,
              columns: [
                { header: "หอผู้ป่วย" },
                { header: "เตียงทั้งหมด", format: "int" },
                { header: inUseHeader, format: countFormat },
                { header: freeHeader, format: countFormat },
                { header: "อัตราครองเตียง (%)", format: "pct" },
              ],
              rows: wards.map((w) => {
                const o = occ(w);
                return [
                  w.name,
                  w.beds > 0 ? w.beds : null,
                  inUse(w),
                  free(w),
                  o === null ? null : round1(o),
                ];
              }),
              footer: [
                [
                  "รวมทั้งโรงพยาบาล",
                  totalBeds > 0 ? totalBeds : null,
                  totalInUse,
                  totalFree,
                  totalOcc === null ? null : round1(totalOcc),
                ],
              ],
              notes: [
                FORMULA_NOTE,
                NEWBORN_NOTE,
                "ผู้ป่วยที่ย้ายหอนับในทุกหอที่อยู่ ยอดรวมคนจึงอาจมากกว่าจำนวนผู้ป่วยจริง",
              ],
            }}
          />
        </div>
      </div>
      <div className="mt-3 grid items-center gap-6 md:grid-cols-[11rem_1fr]">
        <div
          role="img"
          aria-label={`แผนภูมิโดนัทวันนอนผู้ป่วยในตามหอผู้ป่วย ${centerLabel} ${avg1.format(avgCensus)} คน`}
          className="relative mx-auto h-44 w-44"
        >
          <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
            <circle
              cx="18"
              cy="18"
              r={RADIUS}
              fill="none"
              strokeWidth="5"
              className="stroke-zinc-100 dark:stroke-zinc-800"
            />
            {segments
              .filter((s) => s.share > 0)
              .map((s) => (
                <circle
                  key={s.w.ward}
                  cx="18"
                  cy="18"
                  r={RADIUS}
                  fill="none"
                  strokeWidth="5"
                  stroke={s.color}
                  strokeDasharray={`${s.share} ${100 - s.share}`}
                  strokeDashoffset={-s.offset}
                >
                  <title>{`${s.w.name} ${formatNumber(s.w.patientDays)} วันนอน`}</title>
                </circle>
              ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-base font-bold tabular-nums">{avg1.format(avgCensus)}</span>
            <span className="text-xs text-zinc-600 dark:text-zinc-400">{centerLabel}</span>
          </div>
        </div>
        <div className="min-w-0 overflow-x-auto">
          <table className={tableClass}>
            <caption className="sr-only">ผู้ป่วยในตามหอผู้ป่วย {periodSubtitle(range)}</caption>
            <thead className={theadClass}>
              <tr>
                <th scope="col" className={thClass}>หอผู้ป่วย</th>
                <th scope="col" className={thRightClass}>เตียงทั้งหมด</th>
                <th scope="col" className={thRightClass}>{inUseHeader}</th>
                <th scope="col" className={thRightClass}>{freeHeader}</th>
                <th scope="col" className={thRightClass}>อัตราครองเตียง</th>
              </tr>
            </thead>
            <tbody>
              {segments.map((s) => {
                const o = occ(s.w);
                return (
                  <tr key={s.w.ward} className={trClass}>
                    <th scope="row" className={`${tdClass} text-left font-normal`}>
                      <span className="inline-flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-3 w-3 shrink-0 rounded-sm"
                          style={{ backgroundColor: s.color }}
                        />
                        {s.w.name}
                      </span>
                      {s.w.newbornsRoomingIn > 0 && (
                        <span className="mt-0.5 block pl-5 text-zinc-600 dark:text-zinc-400">
                          + ทารกแรกเกิดอยู่กับแม่ {formatNumber(s.w.newbornsRoomingIn)} คน
                          {multiDay && ` · ${formatNumber(s.w.newbornDaysRoomingIn)} วันนอน`} (ไม่คิดเตียง)
                        </span>
                      )}
                    </th>
                    <td className={tdRightClass}>{s.w.beds > 0 ? formatNumber(s.w.beds) : "-"}</td>
                    <td className={tdRightClass}>{fmtCount(inUse(s.w))}</td>
                    <td className={`${tdRightClass} font-medium`}>
                      {free(s.w) === null ? "-" : fmtCount(free(s.w) ?? 0)}
                    </td>
                    <td className={tdRightClass}>
                      <OccupancyBadge pct={o} />
                    </td>
                  </tr>
                );
              })}
              {wards.length === 0 && (
                <tr>
                  <td colSpan={colCount} className="px-3 py-6 text-center text-zinc-600 dark:text-zinc-400">
                    ไม่มีผู้ป่วยในช่วงนี้
                  </td>
                </tr>
              )}
            </tbody>
            {wards.length > 0 && (
              <tfoot>
                <tr className={footClass}>
                  <th scope="row" className={`${tdClass} text-left font-bold`}>รวมทั้งโรงพยาบาล</th>
                  <td className={`${tdRightClass} font-bold`}>{totalBeds > 0 ? formatNumber(totalBeds) : "-"}</td>
                  <td className={`${tdRightClass} font-bold`}>{fmtCount(totalInUse)}</td>
                  <td className={`${tdRightClass} font-bold`}>{totalFree === null ? "-" : fmtCount(totalFree)}</td>
                  <td className={`${tdRightClass} font-bold`}>
                    <OccupancyBadge pct={totalOcc} />
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
          <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">{FORMULA_NOTE}</p>
          {hasNewbornRow && <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{NEWBORN_NOTE}</p>}
        </div>
      </div>
    </section>
  );
}
