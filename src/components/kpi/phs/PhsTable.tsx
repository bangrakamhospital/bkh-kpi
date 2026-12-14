"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Info, Search } from "lucide-react";
import { STATUS_LABELS } from "@/lib/kpi/phs/rate";
import { EXCELLENCE_LABELS } from "@/lib/kpi/phs/registry";
import type { PhsRow, PhsStatus, PhsView } from "@/lib/kpi/phs/types";
import { ExcelDownloadButton, type ExcelCell, type ExcelExport } from "../overview/ExcelDownloadButton";
import {
  chipClass,
  mutedClass,
  subClass,
  tableClass,
  tdClass,
  tdRightClass,
  theadClass,
  thClass,
  thRightClass,
  trClass,
} from "../overview/table-styles";
import { PhsDetailDialog } from "./PhsDetailDialog";
import type { VillageLink } from "./screening-links";
import {
  COMPARABILITY_CHIP,
  COMPARABILITY_LABELS,
  formatCount,
  formatRate,
  PHS_VIEW_TEXT,
  POPULATION_LABELS,
  POPULATION_TITLES,
  STATUS_CHIP,
  SUPPRESSED_COUNTS,
} from "./phs-format";

type SourceFilter = "all" | "hospital" | "province";

const selectClass =
  "rounded-lg border border-zinc-300 bg-surface px-2 py-1.5 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:border-zinc-700";

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "th"));
}

export interface PhsTableProps {
  /** Page wording (default /hospital). */
  view?: PhsView;
  rows: PhsRow[];
  months: string[];
  fiscalYear: number;
  /** "YYYY-MM-DD" cutoff of the own result. */
  dataAsOf: string;
  subtitle: string;
  /** PHS-KPI id -> village breakdown of the matching screening indicator (/hospital). */
  villageLinks?: Record<string, VillageLink>;
  /** Excel rows of the extra KPIs (not PHS-KPI), appended to the export (extraRowsExcel). */
  extraExcel: ExcelCell[][];
  /** Extra popup content of a row (e.g. the district breakdown), loaded on open. */
  renderDetail?: (row: PhsRow) => ReactNode;
  /** PHS-KPI id -> text shown instead of "-" when there is no own result. */
  ownNotes?: Record<string, string>;
  /** Row whose popup is open on the first render. */
  initialOpenId?: string | null;
  /** Small note under the table (/district). */
  footnote?: ReactNode;
}

/** Own A / B for display and Excel; null when hidden (error / small cell). */
function ownCounts(r: PhsRow): { a: number; b: number } | null {
  return r.hospital && !r.hospital.error && !r.hospital.suppressed
    ? { a: r.hospital.a, b: r.hospital.b }
    : null;
}

export function PhsTable({
  view = "hospital",
  rows,
  months,
  fiscalYear,
  dataAsOf,
  subtitle,
  villageLinks = {},
  extraExcel,
  renderDetail,
  ownNotes = {},
  initialOpenId = null,
  footnote,
}: PhsTableProps) {
  const t = PHS_VIEW_TEXT[view];
  const [q, setQ] = useState("");
  const [department, setDepartment] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState<"" | PhsStatus>("");
  const [source, setSource] = useState<SourceFilter>("all");
  const [openId, setOpenId] = useState<string | null>(initialOpenId);

  const departments = useMemo(() => unique(rows.map((r) => r.department)), [rows]);
  const types = useMemo(() => unique(rows.flatMap((r) => r.types)), [rows]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!needle || r.id.toLowerCase().includes(needle) || r.name.toLowerCase().includes(needle)) &&
        (!department || r.department === department) &&
        (!type || r.types.includes(type)) &&
        (!status || r.mainStatus === status) &&
        (source === "all" ||
          (source === "hospital" ? r.hospital !== null : r.hospital === null)),
    );
  }, [rows, q, department, type, status, source]);

  const excel: ExcelExport = {
    fileName: `${t.excelFile}-${fiscalYear}`,
    title: t.excelTitle(fiscalYear),
    subtitle,
    sheetName: `PHS-KPI ${fiscalYear}`,
    columns: [
      { header: "รหัส" },
      { header: "ตัวชี้วัด" },
      { header: "Excellence" },
      { header: "กลุ่มงาน" },
      { header: "เกณฑ์" },
      { header: `${t.own} A`, format: "int" },
      { header: `${t.own} B`, format: "int" },
      { header: `${t.own} (อัตรา)` },
      { header: t.populationExcel },
      { header: "การเทียบ" },
      { header: `${t.provinceExcel} A` },
      { header: `${t.provinceExcel} B` },
      { header: `${t.provinceExcel} อัตรา` },
      { header: "สถานะ" },
      { header: view === "district" ? "สถานะที่จังหวัดรายงาน (อ้างอิง)" : "สถานะ (จังหวัด)" },
      { header: `สถานะ (${t.own})` },
    ],
    rows: [
      ...filtered.map((r) => [
        r.id,
        r.name,
        EXCELLENCE_LABELS[r.excellence] ?? r.excellence,
        r.department,
        r.criteria,
        ownCounts(r)?.a ?? null,
        ownCounts(r)?.b ?? null,
        r.hospital && !r.hospital.error && r.hospital.rate !== null ? r.hospital.rate : null,
        r.population ? POPULATION_TITLES[r.population] : "",
        COMPARABILITY_LABELS[r.comparability] + (r.caveat ? ` (${r.caveat})` : ""),
        r.province?.a ?? null,
        r.province?.b ?? null,
        r.province?.rate ?? null,
        STATUS_LABELS[r.mainStatus] +
          (r.mainSource === "hospital" && view === "hospital" ? ` (${t.own})` : ""),
        STATUS_LABELS[r.provinceStatus],
        r.hospitalStatus ? STATUS_LABELS[r.hospitalStatus] : "",
      ]),
      // Extra KPIs (not PHS-KPI, not in the cards), always listed.
      ...extraExcel,
    ],
    notes: [...t.excelNotes],
  };

  const openRow = openId ? (rows.find((r) => r.id === openId) ?? null) : null;

  return (
    <section
      aria-labelledby="phs-table"
      className="rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm dark:border-zinc-800"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="phs-table" className="text-base font-semibold">
          รายการตัวชี้วัด ({filtered.length} จาก {rows.length})
        </h2>
        <ExcelDownloadButton data={excel} />
      </div>
      <p className={`mt-1 text-xs ${mutedClass}`}>
        {view === "hospital" ? (
          <>
            สถานะและการ์ดสรุปนับตามที่จังหวัดรายงาน (ให้ตรงกับเว็บจังหวัด) ตัวที่จังหวัดยังไม่รายงานใช้ผล รพ. ส่วน <strong>รพ.:</strong> ใต้สถานะคือผล รพ. เทียบเกณฑ์เดียวกัน
            ป้าย <strong>รพ.</strong> = ผู้รับบริการของโรงพยาบาล, <strong>เขต</strong> = ต.บางระกำ เท่านั้น
          </>
        ) : (
          <>
            สถานะ การ์ดสรุป และ Excellence ใช้<strong>ผล HDC ทั้งอำเภอ</strong> ที่คำนวณจากฐาน HDC (43 แฟ้ม) ของทุกหน่วยบริการ 11 ตำบล (ไม่ใช้ HOSxP) เทียบเกณฑ์ของจังหวัด
            ส่วน <strong>ผลจังหวัด</strong> เป็นค่าที่อำเภอรายงานในระบบของจังหวัด แสดงไว้อ้างอิงเท่านั้น ·
            ป้าย <strong>เทียบได้ตรง</strong> = นิยามเดียวกับจังหวัด, <strong>นิยามใกล้เคียง</strong> = นิยามใกล้เคียงแต่ข้อมูลไม่ครบตามหมายเหตุ · กด <strong>รายละเอียด</strong> เพื่อดูนิยามและรายตำบล / รายหมู่
          </>
        )}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="relative">
          <span className="sr-only">ค้นหาตัวชี้วัด</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ค้นหารหัสหรือชื่อตัวชี้วัด"
            className={`${selectClass} w-56 pl-7`}
          />
        </label>
        <label className="text-xs">
          <span className="sr-only">กลุ่มงาน</span>
          <select value={department} onChange={(e) => setDepartment(e.target.value)} className={selectClass}>
            <option value="">กลุ่มงานทั้งหมด</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs">
          <span className="sr-only">ประเภท</span>
          <select value={type} onChange={(e) => setType(e.target.value)} className={selectClass}>
            <option value="">ประเภททั้งหมด</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs">
          <span className="sr-only">สถานะ</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as "" | PhsStatus)}
            className={selectClass}
          >
            <option value="">สถานะทั้งหมด</option>
            <option value="pass">ผ่าน</option>
            <option value="fail">ไม่ผ่าน</option>
            <option value="pending">รอประเมิน</option>
          </select>
        </label>
        {view === "hospital" && (
          <label className="text-xs">
            <span className="sr-only">แหล่งข้อมูล</span>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as SourceFilter)}
              className={selectClass}
            >
              <option value="all">แหล่งข้อมูลทั้งหมด</option>
              <option value="hospital">{t.ownFilter}</option>
              <option value="province">ผลจังหวัดเท่านั้น</option>
            </select>
          </label>
        )}
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className={`${tableClass} min-w-[60rem]`}>
          <thead className={theadClass}>
            <tr>
              <th scope="col" className={thClass}>รหัส</th>
              <th scope="col" className={thClass}>ตัวชี้วัด</th>
              <th scope="col" className={thClass}>กลุ่มงาน</th>
              <th scope="col" className={thClass}>เกณฑ์</th>
              <th scope="col" className={thRightClass}>{t.ownColumn}</th>
              <th scope="col" className={thRightClass}>{t.provinceColumn}</th>
              <th scope="col" className={thClass}>สถานะ</th>
              <th scope="col" className={thClass}>
                <span className="sr-only">รายละเอียด</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id} className={`${trClass} align-top`}>
                <td className={`${tdClass} whitespace-nowrap font-semibold text-brand-700 dark:text-brand-300`}>
                  {r.id}
                </td>
                <td className={`${tdClass} max-w-[22rem]`}>
                  {r.name}
                  <span className={subClass}>
                    {EXCELLENCE_LABELS[r.excellence] ?? r.excellence}
                    {r.types.length > 0 ? ` · ${r.types.join(", ")}` : ""}
                  </span>
                </td>
                <td className={`${tdClass} max-w-[10rem]`}>{r.department}</td>
                <td className={`${tdClass} max-w-[10rem]`}>
                  <span className="line-clamp-3" title={r.criteria}>
                    {r.criteria}
                  </span>
                </td>
                <td className={tdRightClass}>
                  {r.hospital === null ? (
                    <span className={mutedClass}>{ownNotes[r.id] ?? "-"}</span>
                  ) : r.hospital.error ? (
                    <span className="text-red-700 dark:text-red-400">{r.hospital.error}</span>
                  ) : (
                    <>
                      <span className="font-semibold">{formatRate(r.hospital.rate, r.formula)}</span>
                      <span className={subClass}>
                        {r.hospital.suppressed
                          ? SUPPRESSED_COUNTS
                          : `${formatCount(r.hospital.a)} / ${formatCount(r.hospital.b)}`}
                      </span>
                      <span className="mt-0.5 inline-flex flex-wrap justify-end gap-1">
                        {r.population && (
                          <span
                            title={POPULATION_TITLES[r.population]}
                            className={`${chipClass} bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-200`}
                          >
                            {POPULATION_LABELS[r.population]}
                          </span>
                        )}
                        {r.comparability !== "none" && (
                          <span className={`${chipClass} ${COMPARABILITY_CHIP[r.comparability]}`}>
                            {COMPARABILITY_LABELS[r.comparability]}
                          </span>
                        )}
                      </span>
                      {r.caveat && <span className={subClass}>{r.caveat}</span>}
                    </>
                  )}
                </td>
                <td className={tdRightClass}>
                  {r.province ? (
                    <>
                      <span className="font-semibold">{formatRate(r.province.rate, r.formula)}</span>
                      <span className={subClass}>
                        {formatCount(r.province.a)} / {formatCount(r.province.b)}
                      </span>
                    </>
                  ) : (
                    <span className={mutedClass}>-</span>
                  )}
                </td>
                <td className={tdClass}>
                  <span className={`${chipClass} ${STATUS_CHIP[r.mainStatus]}`}>
                    {STATUS_LABELS[r.mainStatus]}
                  </span>
                  {view === "district" ? null : r.mainSource === "hospital" ? (
                    <span className={subClass}>{t.pendingByOwn}</span>
                  ) : r.hospitalStatus && (
                    <span className={subClass}>
                      {t.ownTag}:{" "}
                      <span className={`${chipClass} ${STATUS_CHIP[r.hospitalStatus]}`}>
                        {STATUS_LABELS[r.hospitalStatus]}
                      </span>
                    </span>
                  )}
                </td>
                <td className={tdClass}>
                  <button
                    type="button"
                    onClick={() => setOpenId(r.id)}
                    aria-label={`รายละเอียด ${r.id}`}
                    className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800 hover:bg-brand-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:bg-brand-900/40 dark:text-brand-200"
                  >
                    <Info aria-hidden="true" className="h-3.5 w-3.5" />
                    รายละเอียด
                  </button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className={`${tdClass} py-6 text-center ${mutedClass}`}>
                  ไม่พบตัวชี้วัดตามเงื่อนไข
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {footnote && <p className={`mt-2 text-xs ${mutedClass}`}>{footnote}</p>}

      {openRow && (
        <PhsDetailDialog
          view={view}
          row={openRow}
          months={months}
          dataAsOf={dataAsOf}
          village={villageLinks[openRow.id] ?? null}
          extra={renderDetail?.(openRow)}
          onClose={() => setOpenId(null)}
        />
      )}
    </section>
  );
}
