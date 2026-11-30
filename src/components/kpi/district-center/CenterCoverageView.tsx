"use client";

import { useCallback, useMemo } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  CalendarDays,
  CheckCircle2,
  Clock,
  Info,
  ShieldCheck,
  TriangleAlert,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { DISTRICT_TAMBONS } from "@/lib/kpi/district-areas";
import type {
  CenterCell,
  CenterFinding,
  CenterIndicatorDef,
  CenterSummary,
} from "@/lib/kpi/district-center-types";
import type { DistrictPpVillage } from "@/lib/kpi/district-pp-types";
import { FiscalYearSelect } from "../FiscalYearSelect";
import {
  ExcelDownloadButton,
  type ExcelCell,
  type ExcelExport,
} from "../overview/ExcelDownloadButton";
import { ProgressBar } from "../ProgressBar";
import { StatCard, STAT_TONES } from "../clinic/StatCard";
import { formatNumber, formatPercent, formatThaiDate } from "../format";
import {
  tableClass,
  tdClass,
  tdRightClass,
  theadClass,
  thClass,
  thRightClass,
  trClass,
} from "../overview/table-styles";
import { CenterCoverageFindingCompare } from "./CenterCoverageFindingCompare";
import {
  CenterCoverageCompare,
  type CompareRow,
} from "./CenterCoverageCompare";

const NONE = "—";
const NO_GOAL = "ยังไม่กำหนดเกณฑ์";
const SUPPRESSED = "ปกปิด (จำนวนน้อย)";
const STALE_DAYS = 30;

const selectClass =
  "w-full min-w-40 rounded-lg border border-zinc-300 bg-surface px-2 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:opacity-50 dark:border-zinc-700";
const sectionClass =
  "min-w-0 rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm dark:border-zinc-800";
const mutedText = "text-xs text-zinc-600 dark:text-zinc-400";

const CARD_ICONS: { Icon: LucideIcon; tone: string }[] = [
  { Icon: ShieldCheck, tone: STAT_TONES.sky },
  { Icon: CheckCircle2, tone: STAT_TONES.emerald },
  { Icon: Users, tone: STAT_TONES.amber },
  { Icon: Activity, tone: STAT_TONES.violet },
];

interface Sum {
  target: number;
  done: number;
}

const percentOf = (s: Sum): number | null =>
  s.target > 0 ? (s.done / s.target) * 100 : null;

const mooNum = (v: DistrictPpVillage): number => Number(v.moo) || 0;

const isoDays = (iso: string): number =>
  Date.UTC(
    Number(iso.slice(0, 4)),
    Number(iso.slice(5, 7)) - 1,
    Number(iso.slice(8, 10)),
  ) / 86_400_000;

const goalText = (i: CenterIndicatorDef): string =>
  i.targetPercent === null ? NO_GOAL : `≥ ${formatNumber(i.targetPercent)}%`;

function barClassFor(i: CenterIndicatorDef, pct: number): string {
  if (i.targetPercent === null) return "bg-brand-600";
  return pct >= i.targetPercent ? "bg-emerald-600" : "bg-amber-500";
}

export function CenterCoverageView({
  summary,
  minYear,
  maxYear,
}: {
  summary: CenterSummary;
  minYear: number;
  maxYear: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();

  const { villages, indicators, cells, unitDataAsOf, warnings } = summary;
  const findingRows = summary.findings;

  // Effective filters: invalid URL values are ignored; lower levels need valid parents.
  const unitRaw = sp.get("unit") ?? "";
  const unit = villages.some((v) => v.hospcode === unitRaw) ? unitRaw : "";
  const byUnit = useMemo(
    () => villages.filter((v) => !unit || v.hospcode === unit),
    [villages, unit],
  );
  const tambonRaw = sp.get("tambon") ?? "";
  const tambon = byUnit.some((v) => v.tambon === tambonRaw) ? tambonRaw : "";
  const byTambon = useMemo(
    () => byUnit.filter((v) => !tambon || v.tambon === tambon),
    [byUnit, tambon],
  );
  const mooRaw = sp.get("moo") ?? "";
  const moo = tambon && byTambon.some((v) => v.moo === mooRaw) ? mooRaw : "";
  const filtered = useMemo(
    () => byTambon.filter((v) => !moo || v.moo === moo),
    [byTambon, moo],
  );

  const unitOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const v of villages) m.set(v.hospcode, v.hospName);
    return [...m].sort((a, b) => a[0].localeCompare(b[0]));
  }, [villages]);
  const tambonOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const v of byUnit) m.set(v.tambon, v.tambonName);
    return [...m].sort((a, b) => a[0].localeCompare(b[0]));
  }, [byUnit]);
  // One entry per village (a village served by two units appears twice in byTambon).
  const mooOptions = useMemo(() => {
    const m = new Map<string, DistrictPpVillage>();
    for (const v of byTambon) if (!m.has(v.vid)) m.set(v.vid, v);
    return [...m.values()].sort((a, b) => mooNum(a) - mooNum(b));
  }, [byTambon]);

  const setParams = useCallback(
    (next: Record<string, string>) => {
      const q = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(next)) {
        if (v) q.set(k, v);
        else q.delete(k);
      }
      const s = q.toString();
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    },
    [sp, router, pathname],
  );

  const sortedIndicators = useMemo(
    () => [...indicators].sort((a, b) => a.order - b.order),
    [indicators],
  );
  const coverage = useMemo(
    () => sortedIndicators.filter((i) => i.kind === "coverage"),
    [sortedIndicators],
  );
  const findings = useMemo(
    () => sortedIndicators.filter((i) => i.kind === "finding"),
    [sortedIndicators],
  );
  const comparable = useMemo(
    () => coverage.filter((i) => !i.error),
    [coverage],
  );

  const indRaw = sp.get("ind") ?? "";
  const compareInd =
    comparable.find((i) => i.code === indRaw) ?? comparable[0] ?? null;

  // village key (vid:hospcode) -> code -> {target, done}
  const cellMap = useMemo(() => {
    const m = new Map<string, Map<string, Sum>>();
    for (const c of cells as CenterCell[]) {
      let inner = m.get(c.key);
      if (!inner) {
        inner = new Map();
        m.set(c.key, inner);
      }
      inner.set(c.code, { target: c.target, done: c.done });
    }
    return m;
  }, [cells]);

  const sumOf = useCallback(
    (vs: DistrictPpVillage[], code: string): Sum => {
      const sum: Sum = { target: 0, done: 0 };
      for (const v of vs) {
        const s = cellMap.get(v.key)?.get(code);
        if (s) {
          sum.target += s.target;
          sum.done += s.done;
        }
      }
      return sum;
    },
    [cellMap],
  );

  const totals = useMemo(() => {
    const m = new Map<string, Sum>();
    for (const i of coverage) m.set(i.code, sumOf(filtered, i.code));
    return m;
  }, [coverage, sumOf, filtered]);
  const totalOf = (code: string): Sum => totals.get(code) ?? { target: 0, done: 0 };

  // No done value at all (error-free indicators) -> HDC has no data for this year yet.
  const noData = useMemo(
    () =>
      cells.every((c) => {
        const ind = indicators.find((i) => i.code === c.code);
        return !ind || ind.kind !== "coverage" || ind.error ? true : c.done === 0;
      }),
    [cells, indicators],
  );

  // Findings come only from the server-suppressed summary.findings (district / tambon scope).
  const findingScope: "district" | "tambon" | null =
    unit || moo ? null : tambon ? "tambon" : "district";
  const findingArea = tambon || "6504";
  const findingOf = (code: string): CenterFinding | null =>
    findingScope === null
      ? null
      : (findingRows?.find(
          (f) =>
            f.code === code && f.scope === findingScope && f.areaCode === findingArea,
        ) ?? null);
  const findingCells = (i: CenterIndicatorDef, f: CenterFinding | null) => {
    if (i.error || !f) return { target: null, done: null, pct: null, hidden: false };
    if (f.done === null) return { target: f.target, done: null, pct: null, hidden: true };
    return {
      target: f.target,
      done: f.done,
      pct: f.target > 0 ? (f.done / f.target) * 100 : null,
      hidden: false,
    };
  };
  const findingScopeText = tambon
    ? `ต.${tambonOptions.find(([c]) => c === tambon)?.[1] ?? tambon}`
    : "ทั้งอำเภอ";
  const showFindingCompare = !unit && !tambon && !moo;

  const compare = useMemo<{
    title: string;
    levelLabel: string;
    rows: CompareRow[];
  } | null>(() => {
    if (moo || !compareInd) return null;
    const groups = new Map<string, { label: string; vs: DistrictPpVillage[] }>();
    let filter: "unit" | "tambon" | "moo";
    let title: string;
    let levelLabel: string;
    if (!unit) {
      filter = "unit";
      title = "เปรียบเทียบรายหน่วยบริการ (รพ.สต.)";
      levelLabel = "หน่วยบริการ";
    } else if (!tambon) {
      filter = "tambon";
      title = "เปรียบเทียบรายตำบล";
      levelLabel = "ตำบล";
    } else {
      filter = "moo";
      title = "เปรียบเทียบรายหมู่";
      levelLabel = "หมู่";
    }
    for (const v of filtered) {
      const key =
        filter === "unit" ? v.hospcode : filter === "tambon" ? v.tambon : v.moo;
      const label =
        filter === "unit"
          ? `${v.hospcode} ${v.hospName}`
          : filter === "tambon"
            ? `ต.${v.tambonName}`
            : `หมู่ ${v.moo}${v.villageName ? ` ${v.villageName}` : ""}`;
      const g = groups.get(key);
      if (g) g.vs.push(v);
      else groups.set(key, { label, vs: [v] });
    }
    const rows: CompareRow[] = [...groups].map(([key, g]) => {
      const s = sumOf(g.vs, compareInd.code);
      return {
        key,
        label: g.label,
        filter,
        target: s.target,
        done: s.done,
        percent: percentOf(s),
      };
    });
    // Lowest percent first (needs follow-up); zero-target areas last.
    rows.sort((a, b) => {
      if (a.percent === null && b.percent === null) return a.label.localeCompare(b.label);
      if (a.percent === null) return 1;
      if (b.percent === null) return -1;
      return a.percent - b.percent;
    });
    return { title, levelLabel, rows };
  }, [filtered, unit, tambon, moo, compareInd, sumOf]);

  // Units in the current filter whose HDC data stop > STALE_DAYS before dataAsOf.
  const staleUnits = useMemo(() => {
    if (!unitDataAsOf) return [];
    const inScope = new Set(filtered.map((v) => v.hospcode));
    const asOf = isoDays(summary.dataAsOf);
    return unitDataAsOf.filter(
      (u) =>
        inScope.has(u.hospcode) &&
        (u.lastDate === null || asOf - isoDays(u.lastDate) > STALE_DAYS),
    );
  }, [unitDataAsOf, filtered, summary.dataAsOf]);

  const buildHref = (fy: number) => {
    const q = new URLSearchParams(sp.toString());
    q.set("fy", String(fy));
    return `${pathname}?${q.toString()}`;
  };

  const pickRow = (r: CompareRow) => {
    if (r.filter === "unit") setParams({ unit: r.key, tambon: "", moo: "" });
    else if (r.filter === "tambon") setParams({ tambon: r.key, moo: "" });
    else setParams({ moo: r.key });
  };

  // ---- Excel: exactly what the tables show under the current filter ----
  const filterText = [
    unit ? `รพ.สต. ${unitOptions.find(([c]) => c === unit)?.[1] ?? unit}` : "ทุกหน่วยบริการ",
    tambon ? `ต.${tambonOptions.find(([c]) => c === tambon)?.[1] ?? tambon}` : "ทุกตำบล",
    moo ? `หมู่ ${moo}` : "ทุกหมู่",
  ].join(" / ");
  const excelSubtitle = `ปีงบประมาณ ${summary.fiscalYear} · ข้อมูล ณ วันที่ ${formatThaiDate(summary.dataAsOf)} · แหล่งข้อมูล HDC อำเภอบางระกำ · ตัวกรอง: ${filterText}`;
  const caveatNotes = sortedIndicators
    .filter((i) => i.caveat)
    .map((i) => `${i.name}: ${i.caveat}`);
  const excelNotes = [
    ...warnings,
    ...caveatNotes,
    "ร้อยละ = ผลรวมทำแล้ว ÷ ผลรวมเป้าหมาย (ไม่ใช่ค่าเฉลี่ยของร้อยละ) · ตัวเลขอาจต่างจากหน้าโรงพยาบาล (HOSxP) เพราะนับตามที่อยู่ของประชากรและหน่วยบริการที่รับผิดชอบ",
  ];
  const fileTag = `fy${summary.fiscalYear}`;
  const pageSlug = pathname.split("/").filter(Boolean).pop() ?? "coverage";

  const coverageExcel: ExcelExport = {
    fileName: `district-center-${pageSlug}-coverage-${fileTag}`,
    title: "ความครอบคลุมรายตัวชี้วัด อำเภอบางระกำ",
    subtitle: excelSubtitle,
    sheetName: "ความครอบคลุม",
    columns: [
      { header: "กลุ่ม" },
      { header: "ตัวชี้วัด" },
      { header: "เงื่อนไข" },
      { header: "หมายเหตุ" },
      { header: "เป้าหมาย", format: "int" },
      { header: "ทำแล้ว", format: "int" },
      { header: "คงเหลือ", format: "int" },
      { header: "ร้อยละ", format: "pct" },
      { header: "เกณฑ์" },
    ],
    rows: coverage.map((i): ExcelCell[] => {
      const s = totalOf(i.code);
      const err = Boolean(i.error);
      return [
        i.group,
        i.name,
        i.condition,
        i.error ?? i.caveat ?? "",
        err ? null : s.target,
        err ? null : s.done,
        err ? null : Math.max(0, s.target - s.done),
        err ? null : percentOf(s),
        goalText(i),
      ];
    }),
    notes: excelNotes,
  };

  const findingExcel: ExcelExport = {
    fileName: `district-center-${pageSlug}-findings-${fileTag}`,
    title: `ผลที่พบจากการคัดกรอง ${findingScopeText} อำเภอบางระกำ`,
    subtitle: excelSubtitle,
    sheetName: "ผลที่พบ",
    columns: [
      { header: "กลุ่ม" },
      { header: "ผลที่พบ" },
      { header: "เงื่อนไข" },
      { header: "หมายเหตุ" },
      { header: "ผู้มีผลประเมิน", format: "int" },
      { header: "พบ" },
      { header: "ร้อยละที่พบ", format: "pct" },
    ],
    rows: findings.map((i): ExcelCell[] => {
      const c = findingCells(i, findingOf(i.code));
      return [
        i.group,
        i.name,
        i.condition,
        i.error ?? i.caveat ?? "",
        c.target,
        c.hidden ? SUPPRESSED : c.done,
        c.pct,
      ];
    }),
    notes: [
      ...excelNotes,
      `ผลที่พบแสดงเฉพาะระดับอำเภอหรือตำบล ช่อง "${SUPPRESSED}" คือค่าที่ปกปิดเพื่อป้องกันการระบุตัวบุคคล (อาจรวมค่าที่ปกปิดเพิ่มเพื่อไม่ให้คำนวณย้อนกลับได้)`,
    ],
  };

  const findingCompareInd =
    findings.find((i) => i.code === indRaw && !i.error) ??
    findings.find((i) => !i.error) ??
    null;
  const findingCompareRows = findingCompareInd
    ? DISTRICT_TAMBONS.map((t) => {
        const f =
          findingRows?.find(
            (x) =>
              x.code === findingCompareInd.code &&
              x.scope === "tambon" &&
              x.areaCode === t.code,
          ) ?? null;
        return {
          code: t.code,
          label: `ต.${t.name}`,
          ...findingCells(findingCompareInd, f),
        };
      })
    : [];
  const findingCompareExcel: ExcelExport | null =
    showFindingCompare && findingCompareInd
      ? {
          fileName: `district-center-${pageSlug}-findings-compare-${findingCompareInd.code}-${fileTag}`,
          title: `เปรียบเทียบรายตำบล ผลที่พบ: ${findingCompareInd.name}`,
          subtitle: excelSubtitle,
          sheetName: "ผลที่พบรายตำบล",
          columns: [
            { header: "ตำบล" },
            { header: "ผู้มีผลประเมิน", format: "int" },
            { header: "พบ" },
            { header: "ร้อยละที่พบ", format: "pct" },
          ],
          rows: findingCompareRows.map((r): ExcelCell[] => [
            r.label,
            r.target,
            r.hidden ? SUPPRESSED : r.done,
            r.pct,
          ]),
          notes: [
            "เรียงตามรหัสตำบล ไม่เรียงตามขนาด เพื่อไม่ให้ลำดับเผยค่าที่ปกปิด",
            ...excelNotes,
          ],
        }
      : null;

  const compareExcel: ExcelExport | null =
    compare && compareInd && compare.rows.length > 0
      ? {
          fileName: `district-center-${pageSlug}-compare-${compareInd.code}-${fileTag}`,
          title: `${compare.title}: ${compareInd.name}`,
          subtitle: excelSubtitle,
          sheetName: "เปรียบเทียบ",
          columns: [
            { header: "ชื่อ" },
            { header: "เป้าหมาย", format: "int" },
            { header: "ทำแล้ว", format: "int" },
            { header: "คงเหลือ", format: "int" },
            { header: "ร้อยละ", format: "pct" },
          ],
          rows: compare.rows.map((r) => [
            r.label,
            r.target,
            r.done,
            Math.max(0, r.target - r.done),
            r.percent,
          ]),
          notes: [
            "เรียงตามร้อยละจากน้อยไปมาก (พื้นที่ที่ควรติดตามก่อน) พื้นที่ที่ไม่มีเป้าหมายอยู่ท้ายสุด",
            ...(compareInd.caveat ? [`${compareInd.name}: ${compareInd.caveat}`] : []),
            ...excelNotes,
          ],
        }
      : null;

  // Group indicators by `group` (groups ordered by their first indicator).
  const groupOf = (list: CenterIndicatorDef[]) => {
    const m = new Map<string, CenterIndicatorDef[]>();
    for (const i of list) {
      const g = m.get(i.group);
      if (g) g.push(i);
      else m.set(i.group, [i]);
    }
    return [...m];
  };

  const cardIndicators = coverage.slice(0, 4);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-surface p-3 shadow-sm dark:border-zinc-800">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <CalendarDays
              aria-hidden="true"
              className="h-4 w-4 text-brand-700 dark:text-brand-300"
            />
            ปีงบประมาณ {summary.fiscalYear}
          </span>
          <span className="inline-flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
            <Clock
              aria-hidden="true"
              className="h-4 w-4 text-brand-700 dark:text-brand-300"
            />
            ข้อมูล ณ วันที่ {formatThaiDate(summary.dataAsOf)}
            {summary.closed ? " (ปีงบประมาณปิดแล้ว)" : " (ปีงบประมาณยังไม่สิ้นสุด)"}
          </span>
        </div>
        <div className="max-w-full overflow-x-auto">
          <FiscalYearSelect
            fiscalYear={summary.fiscalYear}
            minYear={minYear}
            maxYear={maxYear}
            buildHref={buildHref}
          />
        </div>
      </div>

      {warnings.length > 0 && (
        <div
          role="note"
          aria-label="ข้อควรระวังของข้อมูล"
          className="rounded-xl border-2 border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-600 dark:bg-amber-950 dark:text-amber-100"
        >
          <p className="flex items-center gap-1.5 font-semibold">
            <TriangleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
            โปรดอ่านก่อนใช้ตัวเลข
          </p>
          <ul className="mt-1 list-disc space-y-1 pl-6">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {noData && summary.fiscalYear > minYear && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
        >
          <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            ฐาน HDC ยังไม่มีข้อมูลผลงานของปีงบนี้ (ข้อมูลล่าช้า) ลองเลือกปีงบ{" "}
            <Link
              href={`${pathname}?fy=${minYear}`}
              className="font-semibold underline"
            >
              {minYear}
            </Link>
          </p>
        </div>
      )}

      <div className="space-y-3 rounded-xl border border-zinc-200 bg-surface p-3 shadow-sm dark:border-zinc-800">
        <div className="flex flex-wrap gap-3">
          <label className="min-w-40 flex-1 space-y-1">
            <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              หน่วยบริการ (รพ.สต.)
            </span>
            <select
              className={selectClass}
              value={unit}
              onChange={(e) =>
                setParams({ unit: e.target.value, tambon: "", moo: "" })
              }
            >
              <option value="">ทั้งหมด ({unitOptions.length} หน่วย)</option>
              {unitOptions.map(([code, name]) => (
                <option key={code} value={code}>
                  {code} {name}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-40 flex-1 space-y-1">
            <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              ตำบล
            </span>
            <select
              className={selectClass}
              value={tambon}
              onChange={(e) => setParams({ tambon: e.target.value, moo: "" })}
            >
              <option value="">ทั้งหมด ({tambonOptions.length} ตำบล)</option>
              {tambonOptions.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-40 flex-1 space-y-1">
            <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              หมู่
            </span>
            <select
              className={selectClass}
              value={moo}
              disabled={!tambon}
              onChange={(e) => setParams({ moo: e.target.value })}
            >
              <option value="">
                {tambon
                  ? `ทั้งหมด (${mooOptions.length} หมู่)`
                  : "เลือกตำบลก่อน"}
              </option>
              {tambon &&
                mooOptions.map((v) => (
                  <option key={v.vid} value={v.moo}>
                    หมู่ {v.moo}
                    {v.villageName ? ` ${v.villageName}` : ""}
                  </option>
                ))}
            </select>
          </label>
        </div>
      </div>

      {cardIndicators.length > 0 && (
        <div
          role="group"
          aria-label="ภาพรวมตัวชี้วัดหลัก"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          {cardIndicators.map((i, idx) => {
            const s = totalOf(i.code);
            const pct = percentOf(s);
            const { Icon, tone } = CARD_ICONS[idx % CARD_ICONS.length];
            return (
              <StatCard
                key={i.code}
                title={i.name}
                value={i.error || pct === null ? NONE : `${formatPercent(pct)}%`}
                sub={
                  i.error
                    ? "โหลดข้อมูลไม่สำเร็จ"
                    : `${formatNumber(s.done)} จาก ${formatNumber(s.target)} ${i.unit}`
                }
                Icon={Icon}
                tone={tone}
              />
            );
          })}
        </div>
      )}

      <div className="space-y-1">
        <p className={mutedText}>
          ข้อมูลจาก HDC อำเภอ (43 แฟ้ม) ถึงวันที่ {formatThaiDate(summary.dataAsOf)} นับตามที่อยู่ของประชากรและหน่วยบริการที่รับผิดชอบ ตัวเลขอาจต่างจากหน้าโรงพยาบาล (HOSxP) แต่ละตัวชี้วัดแสดงแยกกัน ไม่นำมารวมกัน
        </p>
        {staleUnits.length > 0 && (
          <p
            role="note"
            className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
          >
            ข้อมูลใน HDC ของบางหน่วยยังส่งไม่ถึงวันที่ข้อมูล (ขาดเกิน {STALE_DAYS} วัน) ผลงานจึงอาจต่ำกว่าจริง:{" "}
            {staleUnits
              .map(
                (u) =>
                  `${u.hospcode} ${u.hospName} (${u.lastDate ? `ถึง ${formatThaiDate(u.lastDate)}` : "ยังไม่มีข้อมูล"})`,
              )
              .join(", ")}
          </p>
        )}
      </div>

      {compare && compareInd && compare.rows.length > 0 && (
        <CenterCoverageCompare
          title={compare.title}
          levelLabel={compare.levelLabel}
          indicators={comparable}
          selected={compareInd}
          onSelect={(code) => setParams({ ind: code })}
          rows={compare.rows}
          onPick={pickRow}
          excel={compareExcel}
        />
      )}

      <section aria-label="ความครอบคลุมรายตัวชี้วัด" className={sectionClass}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="text-base font-semibold">ความครอบคลุมรายตัวชี้วัด</h2>
          {coverage.length > 0 && <ExcelDownloadButton data={coverageExcel} />}
        </div>
        {coverage.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">
            ไม่พบรายการ
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className={`${tableClass} min-w-[56rem]`}>
              <caption className="sr-only">
                ความครอบคลุมรายตัวชี้วัด เป้าหมาย ทำแล้ว คงเหลือ และร้อยละ
              </caption>
              <thead className={theadClass}>
                <tr>
                  <th scope="col" className={thClass}>ตัวชี้วัด</th>
                  <th scope="col" className={thRightClass}>เป้าหมาย</th>
                  <th scope="col" className={thRightClass}>ทำแล้ว</th>
                  <th scope="col" className={thRightClass}>คงเหลือ</th>
                  <th scope="col" className={thClass}>ร้อยละ</th>
                  <th scope="col" className={thClass}>เกณฑ์</th>
                </tr>
              </thead>
              {groupOf(coverage).map(([group, list]) => (
                <tbody key={group}>
                  <tr className="bg-zinc-100 dark:bg-zinc-800">
                    <th
                      scope="colgroup"
                      colSpan={6}
                      className="px-3 py-1.5 text-left text-xs font-semibold"
                    >
                      {group}
                    </th>
                  </tr>
                  {list.map((i) => {
                    const s = totalOf(i.code);
                    const err = Boolean(i.error);
                    const pct = percentOf(s);
                    return (
                      <tr key={i.code} className={trClass}>
                        <td className={tdClass}>
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-medium">{i.name}</p>
                            <p className={mutedText}>{i.condition}</p>
                            {i.caveat && <p className={mutedText}>{i.caveat}</p>}
                            {i.error && (
                              <p
                                role="alert"
                                className="text-xs font-semibold text-red-700 dark:text-red-300"
                              >
                                {i.error}
                              </p>
                            )}
                          </div>
                        </td>
                        <td className={tdRightClass}>
                          {err ? NONE : formatNumber(s.target)}
                        </td>
                        <td className={tdRightClass}>
                          {err ? NONE : formatNumber(s.done)}
                        </td>
                        <td className={tdRightClass}>
                          {err ? NONE : formatNumber(Math.max(0, s.target - s.done))}
                        </td>
                        <td className={tdClass}>
                          {err || pct === null ? (
                            NONE
                          ) : (
                            <div className="space-y-1">
                              <span className="font-semibold tabular-nums">
                                {formatPercent(pct)}%
                              </span>
                              <ProgressBar
                                percent={pct}
                                targetPercent={i.targetPercent}
                                barClass={barClassFor(i, pct)}
                                label={`ความครอบคลุม ${i.name}`}
                              />
                            </div>
                          )}
                        </td>
                        <td className={tdClass}>{goalText(i)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
        )}
      </section>

      {findings.length > 0 && (
        <section aria-label="ผลที่พบจากการคัดกรอง" className={sectionClass}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="text-base font-semibold">ผลที่พบจากการคัดกรอง</h2>
            {findingScope !== null && <ExcelDownloadButton data={findingExcel} />}
          </div>
          <p className={`mt-1 ${mutedText}`}>
            ร้อยละที่พบสูงไม่ได้หมายความว่าดีหรือไม่ดี จึงไม่เทียบกับเกณฑ์ · แสดงเฉพาะระดับอำเภอหรือตำบล ค่าที่จำนวนน้อยจะแสดงว่า &quot;{SUPPRESSED}&quot; เพื่อป้องกันการระบุตัวบุคคล
          </p>
          {findingScope === null ? (
            <p
              role="note"
              className="mt-3 rounded-lg border border-zinc-300 bg-zinc-50 p-3 text-sm text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
            >
              ผลที่พบจากการคัดกรองแสดงเฉพาะระดับตำบลหรือทั้งอำเภอ เพื่อปกป้องข้อมูลส่วนบุคคล เมื่อเลือกหน่วยบริการหรือหมู่จึงไม่แสดงตัวเลข ล้างตัวกรองหน่วยบริการ/หมู่ (หรือเลือกเฉพาะตำบล) เพื่อดูผลที่พบ
            </p>
          ) : (
          <>
          <p className={`mt-2 text-sm font-medium`}>พื้นที่: {findingScopeText}</p>
          <div className="mt-3 overflow-x-auto">
            <table className={`${tableClass} min-w-[44rem]`}>
              <caption className="sr-only">
                ผลที่พบจากการคัดกรอง จำนวนผู้มีผลประเมิน จำนวนที่พบ และร้อยละที่พบ
              </caption>
              <thead className={theadClass}>
                <tr>
                  <th scope="col" className={thClass}>ผลที่พบ</th>
                  <th scope="col" className={thRightClass}>ผู้มีผลประเมิน</th>
                  <th scope="col" className={thRightClass}>พบ</th>
                  <th scope="col" className={thRightClass}>ร้อยละที่พบ</th>
                </tr>
              </thead>
              {groupOf(findings).map(([group, list]) => (
                <tbody key={group}>
                  <tr className="bg-zinc-100 dark:bg-zinc-800">
                    <th
                      scope="colgroup"
                      colSpan={4}
                      className="px-3 py-1.5 text-left text-xs font-semibold"
                    >
                      {group}
                    </th>
                  </tr>
                  {list.map((i) => {
                    const c = findingCells(i, findingOf(i.code));
                    return (
                      <tr key={i.code} className={trClass}>
                        <td className={tdClass}>
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-medium">{i.name}</p>
                            <p className={mutedText}>{i.condition}</p>
                            {i.caveat && <p className={mutedText}>{i.caveat}</p>}
                            {i.error && (
                              <p
                                role="alert"
                                className="text-xs font-semibold text-red-700 dark:text-red-300"
                              >
                                {i.error}
                              </p>
                            )}
                          </div>
                        </td>
                        <td className={tdRightClass}>
                          {c.target === null ? NONE : formatNumber(c.target)}
                        </td>
                        <td className={tdRightClass}>
                          {c.hidden
                            ? SUPPRESSED
                            : c.done === null
                              ? NONE
                              : formatNumber(c.done)}
                        </td>
                        <td className={tdRightClass}>
                          {c.pct === null ? NONE : `${formatPercent(c.pct)}%`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
          </>
          )}
        </section>
      )}

      {showFindingCompare && findingCompareInd && (
        <CenterCoverageFindingCompare
          indicators={findings.filter((i) => !i.error)}
          selected={findingCompareInd}
          onSelect={(code) => setParams({ ind: code })}
          rows={findingCompareRows.map((r) => ({
            key: r.code,
            label: r.label,
            target: r.target,
            done: r.done,
            hidden: r.hidden,
            percent: r.pct,
          }))}
          suppressedText={SUPPRESSED}
          excel={findingCompareExcel}
        />
      )}
    </div>
  );
}
