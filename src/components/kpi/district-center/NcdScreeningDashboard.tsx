import Link from "next/link";
import { connection } from "next/server";
import { getDistrictScreening } from "@/lib/kpi/district";
import { HDC_MIN_FISCAL_YEAR } from "@/lib/kpi/district-areas";
import { fiscalYearOf, todayIsoDate } from "@/lib/kpi/fiscal-year";
import { targetOperatorSign } from "@/lib/kpi/screening-indicators";
import type { DistrictScreeningResult } from "@/lib/kpi/types";
import { DistrictScreeningTable } from "../DistrictScreeningTable";
import { districtLabel, numeratorLabel } from "../district-codes";
import { formatNumber, formatPercent } from "../format";
import {
  AlertBox,
  CenterDataHeader,
  NoDataNotice,
  parseFiscalYear,
  type Param,
} from "./center-shared";

const CODES = ["DM", "HT", "DMC", "HTC"] as const;
type NcdCode = (typeof CODES)[number];

const BASE = "/district/center/ncd";
const href = (code: NcdCode, fy: number): string =>
  `${BASE}?code=${code}&fy=${fy}`;

function parseCode(raw: Param): { code: NcdCode; error?: string } {
  if (raw === undefined) return { code: "DM" };
  const hit = CODES.find((c) => c === raw);
  if (hit) return { code: hit };
  return {
    code: "DM",
    error: `ตัวชี้วัดต้องเป็น ${CODES.join(", ")} (ตัวอย่าง: ?code=DM)`,
  };
}

interface Loaded {
  code: NcdCode;
  result: DistrictScreeningResult | null;
}

const noData = (r: DistrictScreeningResult): boolean =>
  r.tambons.every((t) => !t.error && t.numerator === 0);

export async function NcdScreeningDashboard({
  searchParams,
}: {
  searchParams: Promise<{ code?: Param; fy?: Param }>;
}) {
  const params = await searchParams;
  await connection();
  const maxYear = fiscalYearOf(todayIsoDate());
  const parsedCode = parseCode(params.code);
  const parsedFy = parseFiscalYear(params.fy, maxYear);
  const { code } = parsedCode;

  if (parsedFy.error) {
    return (
      <div className="space-y-4">
        <AlertBox message={parsedFy.error} />
        <CenterDataHeader
          title="คัดกรองโรคเรื้อรัง"
          fiscalYear={maxYear}
          dataAsOf={null}
          maxYear={maxYear}
          buildHref={(y) => href(code, y)}
        />
      </div>
    );
  }
  const fy = parsedFy.year;

  // One after another: the HDC pool has only 5 connections.
  const loaded: Loaded[] = [];
  for (const c of CODES) {
    try {
      loaded.push({ code: c, result: await getDistrictScreening(c, fy) });
    } catch {
      loaded.push({ code: c, result: null });
    }
  }
  const selected = loaded.find((l) => l.code === code);
  const ok = loaded.flatMap((l) => (l.result ? [l.result] : []));
  const dataAsOf = ok[0]?.dataAsOf ?? null;
  const allEmpty = ok.length > 0 && ok.every(noData);

  return (
    <div className="space-y-4">
      {parsedCode.error && <AlertBox message={parsedCode.error} />}
      <CenterDataHeader
        title="คัดกรองโรคเรื้อรัง"
        fiscalYear={fy}
        dataAsOf={dataAsOf}
        maxYear={maxYear}
        buildHref={(y) => href(code, y)}
      />

      {allEmpty && fy > HDC_MIN_FISCAL_YEAR && (
        <NoDataNotice tryHref={href(code, HDC_MIN_FISCAL_YEAR)} />
      )}

      <nav aria-label="เลือกตัวชี้วัด">
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {loaded.map(({ code: c, result }) => {
            const active = c === code;
            return (
              <li key={c} className="min-w-0">
                <Link
                  href={href(c, fy)}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-full flex-col gap-1 rounded-xl border bg-surface p-4 shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                    active
                      ? "border-brand-600 ring-2 ring-brand-600"
                      : "border-zinc-200 hover:bg-brand-50 dark:border-zinc-800 dark:hover:bg-brand-900/40"
                  }`}
                >
                  <span className="text-sm font-semibold">{districtLabel(c)}</span>
                  {result ? (
                    <>
                      <span className="text-base font-bold tabular-nums">
                        {formatPercent(result.district.percent)}%
                      </span>
                      <span className="text-xs text-zinc-600 dark:text-zinc-400">
                        A {formatNumber(result.district.numerator)} / B{" "}
                        {formatNumber(result.district.denominator)}
                      </span>
                      <span className="text-xs text-zinc-600 dark:text-zinc-400">
                        เกณฑ์ {targetOperatorSign(result.targetOperator)}{" "}
                        {formatNumber(result.targetPercent)}%
                      </span>
                    </>
                  ) : (
                    <span
                      role="alert"
                      className="text-xs font-semibold text-red-700 dark:text-red-300"
                    >
                      โหลดข้อมูลตัวชี้วัดนี้ไม่สำเร็จ
                    </span>
                  )}
                  <span className="mt-auto pt-1 text-xs font-medium text-brand-800 dark:text-brand-200">
                    {active ? "กำลังแสดงตารางด้านล่าง" : "ดูตารางรายตำบล"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {selected?.result ? (
        <>
          <DistrictScreeningTable result={selected.result} />
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            หมายเหตุ: {selected.result.note} (ดูคอลัมน์ &quot;ข้อมูลถึง&quot;
            และกดที่ชื่อตำบลเพื่อดูรายหมู่และความสดรายหน่วย) B ={" "}
            {selected.result.population}, A = {numeratorLabel(code)}
          </p>
        </>
      ) : (
        <AlertBox message="ไม่สามารถโหลดข้อมูลตัวชี้วัดที่เลือกได้ในขณะนี้ กรุณาลองใหม่ภายหลัง" />
      )}
    </div>
  );
}
