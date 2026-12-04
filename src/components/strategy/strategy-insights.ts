/**
 * Pure computations behind the Executive and Align views of /strategy
 * (no React). Every figure shown on those views is derived here from the
 * dataset, so an import really changes what is shown. Logic ports the
 * former standalone dashboard (initExecutiveView, buildAutoDomainAlignments,
 * resolveHaMatches, renderDataQualityAudit).
 */
import type {
  Cell,
  HaItem,
  Kpi,
  StrategyDashboardData,
} from "@/lib/kpi/strategy-types";
import { fmtCell, fmtTarget, hasValue2569, parseNum } from "@/lib/kpi/strategy-format";

// ---------------------------------------------------------------------------
// Basic helpers
// ---------------------------------------------------------------------------

export interface PassStats {
  pass: number;
  fail: number;
  total: number;
  /** 0..100 */
  pct: number;
}

export function passStats(list: Kpi[]): PassStats {
  const pass = list.filter((k) => k.status === 1).length;
  const fail = list.filter((k) => k.status === 0).length;
  const total = list.length;
  return { pass, fail, total, pct: total ? (pass / total) * 100 : 0 };
}

/** Rich text without markup: plain strings, bold parts and code chips. */
export type RichSegment = string | { strong: string } | { code: string };
export type RichText = RichSegment[];

const strong = (text: string): RichSegment => ({ strong: text });
const code = (text: string): RichSegment => ({ code: text });

/** "75.68" style percent with 2 decimals (same as the original summary note). */
export function pct2(n: number): string {
  return Number(n).toFixed(2);
}

function isReported(v: Cell | null | undefined): v is Cell {
  if (v === "" || v === null || v === undefined) return false;
  const s = String(v);
  return s !== "NA" && s !== "N/A";
}

export interface LatestEntry {
  quarter: "Q1" | "Q2" | "Q3" | "Q4" | null;
  raw: Cell;
  disp: string;
}

/** Latest reported quarter of a KPI (Q4 first), or "รอผล" / "—". */
export function latestKpiEntry(k: Kpi | null | undefined): LatestEntry {
  if (!k) return { quarter: null, raw: "", disp: "—" };
  for (let i = 3; i >= 0; i--) {
    const v = k.q[i];
    if (isReported(v) && String(v) !== "-") {
      return { quarter: `Q${i + 1}` as LatestEntry["quarter"], raw: v, disp: fmtCell(v) };
    }
  }
  return { quarter: null, raw: "", disp: "รอผล" };
}

export function statusWord(k: Kpi | null | undefined): string {
  if (!k) return "ไม่พบข้อมูล";
  return k.status === 1 ? "ผ่าน" : "ไม่ผ่าน";
}

export interface HaSpan {
  /** "35.97 (ปี 65) → 44.87 (ปี 69)" or "รอข้อมูล". */
  text: string;
  firstNum: number | null;
  lastNum: number | null;
  lastRaw: Cell;
}

const SHORT_YEARS = ["65", "66", "67", "68", "69"];

/** First and last reported year of an HA indicator. */
export function haSpan(item: HaItem | null | undefined): HaSpan {
  if (!item) return { text: "—", firstNum: null, lastNum: null, lastRaw: "" };
  const valid = item.years
    .map((v, i) => [SHORT_YEARS[i], v] as const)
    .filter(([, v]) => isReported(v));
  if (!valid.length) return { text: "รอข้อมูล", firstNum: null, lastNum: null, lastRaw: "" };
  const [firstYr, firstVal] = valid[0];
  const [lastYr, lastVal] = valid[valid.length - 1];
  let firstNum = parseNum(firstVal);
  const lastNum = parseNum(lastVal);
  if (firstNum !== null && lastNum !== null && lastNum > 20 && firstNum > 0 && firstNum <= 1) {
    firstNum = Number((firstNum * 100).toFixed(2));
  }
  const text =
    firstYr === lastYr
      ? `${fmtCell(lastVal)} (ปี ${lastYr})`
      : `${fmtCell(firstVal)} (ปี ${firstYr}) → ${fmtCell(lastVal)} (ปี ${lastYr})`;
  return { text, firstNum, lastNum, lastRaw: lastVal };
}

/** First KPI whose name contains one of the keywords (in order), else the code. */
export function findKpi(list: Kpi[], keywords: string[], fallbackCode?: string): Kpi | null {
  for (const kw of keywords) {
    const low = kw.toLowerCase();
    const found = list.find((k) => k.name.toLowerCase().includes(low));
    if (found) return found;
  }
  if (fallbackCode) {
    return list.find((k) => k.code.toUpperCase() === fallbackCode.toUpperCase()) ?? null;
  }
  return null;
}

/** First HA item whose name contains a keyword, preferring sections containing `secPrefix`. */
export function findHa(items: HaItem[], keywords: string[], secPrefix = ""): HaItem | null {
  const pool = secPrefix ? items.filter((it) => it.secName.includes(secPrefix)) : items;
  for (const kw of keywords) {
    const low = kw.toLowerCase();
    const found = pool.find((it) => it.name.toLowerCase().includes(low));
    if (found) return found;
  }
  return secPrefix ? findHa(items, keywords, "") : null;
}

/**
 * Resolves an "รหัส HA" cell: section codes ("I-2", "III-3: HbA1C"), Part IV
 * item / section numbers ("78", "100"), or keywords; several separated by
 * ";" or "|". Up to 2 items per token.
 */
export function resolveHaMatches(
  items: HaItem[],
  linkStr: string,
): { matched: HaItem[]; unmatched: string[] } {
  const matched: HaItem[] = [];
  const unmatched: string[] = [];
  if (!linkStr || !linkStr.trim()) return { matched, unmatched };
  const seen = new Set<number>();
  const tokens = linkStr
    .split(/[;|]+/)
    .map((s) => s.trim())
    .filter((s) => s && s !== "-" && s.toUpperCase() !== "NA");

  for (const tok of tokens) {
    let found: HaItem[] = [];
    const m = tok.match(
      /^(I{1,3}-\d+(?:\.\d+)?(?:\s*[ก-ฮ](?:\/[ก-ฮ])?)?|IV-\d+|\d{1,3})\.?\s*(?:[:\-–]\s*(.*))?$/i,
    );
    if (m) {
      const codePart = m[1].trim();
      const kwPart = (m[2] ?? "").trim().toLowerCase();
      if (/^\d{1,3}$/.test(codePart)) {
        const numPrefix = new RegExp(`^${codePart}(?:\\.|\\s)`);
        found = items.filter((it) => numPrefix.test(it.name) || it.secName.startsWith(`${codePart} `));
        if (kwPart && found.length > 1) {
          const narrowed = found.filter((it) => it.name.toLowerCase().includes(kwPart));
          if (narrowed.length) found = narrowed;
        }
      } else {
        const up = codePart.toUpperCase();
        found = items.filter((it) => {
          const sec = it.secName.toUpperCase();
          return sec.startsWith(up) || sec.includes(`[${up}`);
        });
        if (kwPart) found = found.filter((it) => it.name.toLowerCase().includes(kwPart));
      }
    }
    if (!found.length) {
      const low = tok.toLowerCase();
      found = items.filter(
        (it) => it.name.toLowerCase().includes(low) || it.secName.toLowerCase().includes(low),
      );
    }
    if (found.length) {
      for (const it of found.slice(0, 2)) {
        if (!seen.has(it.idx)) {
          seen.add(it.idx);
          matched.push(it);
        }
      }
    } else {
      unmatched.push(tok);
    }
  }
  return { matched, unmatched };
}

type SummaryRow = StrategyDashboardData["summary69"][number];

function summaryTotalRow(rows: SummaryRow[]): SummaryRow | null {
  return rows.find((r) => String(r[0]).includes("รวม")) ?? null;
}

/** "K31–K37" (first–last code) or a single code. */
function codeRange(list: Kpi[]): string {
  if (!list.length) return "";
  const first = list[0].code;
  const last = list[list.length - 1].code;
  return first === last ? first : `${first}–${last}`;
}

interface GroupMismatch {
  label: string;
  codes: string;
  sumPass: number;
  sumFail: number;
  pass: number;
  fail: number;
}

/**
 * Per-group rows of a summary table (in sheet order, matched to the group
 * index) whose pass / fail counts differ from the per-row results.
 */
function groupMismatches(rows: SummaryRow[], kpis: Kpi[], groupCount: number): GroupMismatch[] {
  const groupRows = rows.filter((r) => !String(r[0]).includes("รวม"));
  if (groupRows.length !== groupCount) return [];
  const out: GroupMismatch[] = [];
  groupRows.forEach((r, idx) => {
    const items = kpis.filter((k) => k.groupIdx === idx);
    const s = passStats(items);
    if (Number(r[2]) !== s.pass || Number(r[3]) !== s.fail) {
      out.push({
        label: String(r[0]),
        codes: codeRange(items),
        sumPass: Number(r[2]),
        sumFail: Number(r[3]),
        pass: s.pass,
        fail: s.fail,
      });
    }
  });
  return out;
}

export interface SummaryMismatch {
  /** As written in the sheet. */
  sumTotal: number;
  sumPass: number;
  sumFail: number;
  sumPct: number;
  groups: GroupMismatch[];
}

/** The "รวม" row of a KPI summary table when it disagrees with the per-row results. */
export function summaryMismatch(
  rows: SummaryRow[],
  kpis: Kpi[],
  groupCount: number,
): SummaryMismatch | null {
  const total = summaryTotalRow(rows);
  if (!total) return null;
  const s = passStats(kpis);
  if (Number(total[2]) === s.pass && Number(total[3]) === s.fail) return null;
  return {
    sumTotal: Number(total[1]),
    sumPass: Number(total[2]),
    sumFail: Number(total[3]),
    sumPct: Number(total[4]),
    groups: groupMismatches(rows, kpis, groupCount),
  };
}

// ---------------------------------------------------------------------------
// Executive view
// ---------------------------------------------------------------------------

/** Short two-line chart labels of the known 2569 strategies. */
const KNOWN_STRATEGY_LABELS: Record<string, string[]> = {
  "ยุทธศาสตร์ที่ 1 การพัฒนาระบบบริการสุขภาพสู่ความเป็นเลิศ": ["ยุทธศาสตร์ที่ 1", "(บริการสู่ความเป็นเลิศ)"],
  "ยุทธศาสตร์ที่ 2 การพัฒนาสุขภาวะเชิงรุกและการจัดการโรคสำคัญในพื้นที่": [
    "ยุทธศาสตร์ที่ 2",
    "(สุขภาวะเชิงรุก/พื้นที่)",
  ],
  "ยุทธศาสตร์ที่ 3 การขับเคลื่อนองค์กรด้วยดิจิทัลและนวัตกรรม": ["ยุทธศาสตร์ที่ 3", "(ดิจิทัลและนวัตกรรม)"],
  "ยุทธศาสตร์ที่ 4 การบริหารจัดการองค์กรสู่ความยั่งยืนและมีประสิทธิภาพ": [
    "ยุทธศาสตร์ที่ 4",
    "(บริหารองค์กรยั่งยืน)",
  ],
};

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

/** Two-line x-axis label of a strategy column. */
export function strategyChartLabel(name: string): string[] {
  const known = KNOWN_STRATEGY_LABELS[name.trim()];
  if (known) return known;
  const m = name.trim().match(/^(ยุทธศาสตร์ที่\s*\d+)\.?\s*(.*)$/);
  if (m) return m[2] ? [m[1], `(${truncate(m[2], 22)})`] : [m[1]];
  return [truncate(name, 28)];
}

export interface StrategyStat extends PassStats {
  idx: number;
  name: string;
  chartLabel: string[];
}

export interface FinanceInsight {
  /** "ระดับ 3", or null when no financial-crisis KPI / HA item exists. */
  level69: string | null;
  level68: string | null;
  /** Lower level = better. */
  trend: "better" | "worse" | "same" | null;
  /** "NWC บวก" / "NWC ติดลบ" / "NWC <text>". */
  nwc: string | null;
  /** "ความพึงพอใจรวม 90.9%" */
  satisfaction: string | null;
  /** "Smart Hospital ระดับทอง" */
  smartHospital: string | null;
}

export interface TrendInsight {
  labels: string[];
  /** HA I-2 "ร้อยละของตัวชี้วัดตามแผนยุทธศาสตร์…" 2565..2569 (null = not reported / not found). */
  haReported: (number | null)[];
  /** Per-row count of the KPI sheets (2568, 2569 only). */
  counted: (number | null)[];
  haItemFound: boolean;
  note: RichText;
}

export interface ExecutiveInsights {
  all69: PassStats;
  all68: PassStats;
  strategies: StrategyStat[];
  failed69: Kpi[];
  haTotal: number;
  ha69Count: number;
  /** "หมายเหตุ: ตารางสรุปท้ายชีต…" or the automatic-count note. */
  passNote: string;
  finance: FinanceInsight;
  trend: TrendInsight;
}

const FIN_KPI_KEYWORDS = ["วิฤตทางการเงิน", "วิกฤตทางการเงิน"];

function levelText(v: Cell): string {
  const s = String(v);
  return s.includes("ระดับ") ? s : `ระดับ ${fmtCell(v)}`;
}

function nwcText(k: Kpi | null): string | null {
  if (!k) return null;
  const e = latestKpiEntry(k);
  if (!e.quarter) return null;
  if (typeof e.raw === "number") return e.raw >= 0 ? "NWC บวก" : "NWC ติดลบ";
  const n = parseNum(e.raw);
  if (n !== null && !/บวก|ลบ/.test(e.disp)) return n >= 0 ? "NWC บวก" : "NWC ติดลบ";
  return `NWC ${e.disp}`;
}

export function financeInsight(data: StrategyDashboardData): FinanceInsight {
  const finHa = data.haItems.find(
    (it) => it.name.includes("วิกฤตการณ์ทางการเงิน") || it.name.includes("ระดับวิกฤตทางการเงิน"),
  );
  const fin69 = findKpi(data.kpi2569, FIN_KPI_KEYWORDS);
  const fin68 = findKpi(data.kpi2568, FIN_KPI_KEYWORDS);
  const e69 = latestKpiEntry(fin69);
  const e68 = latestKpiEntry(fin68);
  const raw69: Cell | null = e69.quarter ? e69.raw : finHa && isReported(finHa.years[4]) ? finHa.years[4] : null;
  const raw68: Cell | null = e68.quarter ? e68.raw : finHa && isReported(finHa.years[3]) ? finHa.years[3] : null;

  const n69 = raw69 === null ? null : parseNum(raw69);
  const n68 = raw68 === null ? null : parseNum(raw68);
  const trend =
    n69 === null || n68 === null ? null : n69 < n68 ? "better" : n69 > n68 ? "worse" : "same";

  const sat = findKpi(data.kpi2569, ["ความพึงพอใจโดยรวม"]);
  const satEntry = latestKpiEntry(sat);
  const satisfaction = satEntry.quarter
    ? `ความพึงพอใจรวม ${satEntry.disp}${satEntry.disp.includes("%") ? "" : "%"}`
    : null;

  const smartHa = data.haItems.find((it) => it.name.includes("Smart Hospital"));
  const smartRaw = haSpan(smartHa).lastRaw;
  const smartHospital = smartHa && smartRaw !== "" ? `Smart Hospital ${fmtCell(smartRaw)}` : null;

  return {
    level69: raw69 === null ? null : levelText(raw69),
    level68: raw68 === null ? null : levelText(raw68),
    trend,
    nwc: nwcText(findKpi(data.kpi2569, ["nwc"])),
    satisfaction,
    smartHospital,
  };
}

const TREND_LABELS = ["ปี 2565", "ปี 2566", "ปี 2567", "ปี 2568", "ปี 2569"];
/** HA target for the organisation-level achievement (> 80%). */
export const HA_STRATEGY_TARGET = 80;

function trendInsight(
  data: StrategyDashboardData,
  all69: PassStats,
  all68: PassStats,
  strategies: StrategyStat[],
): TrendInsight {
  const haItem = data.haItems.find((it) => it.name.includes("แผนยุทธศาสตร์และเข็มมุ่งระดับองค์กร"));
  const haReported = haItem ? haItem.years.map((v) => parseNum(v)) : [null, null, null, null, null];
  const counted = [
    null,
    null,
    null,
    all68.total ? Number(pct2(all68.pct)) : null,
    all69.total ? Number(pct2(all69.pct)) : null,
  ];

  const note: RichText = [];
  const ha68 = haReported[3];
  const ha69 = haReported[4];
  if (ha68 !== null && ha69 !== null) {
    note.push(
      `ผลการบรรลุ KPI ระดับองค์กร${ha69 >= ha68 ? "ฟื้นตัวจาก " : "ลดลงจาก "}`,
      strong(`${pct2(ha68)}%`),
      ` ในปี 2568 ${ha69 >= ha68 ? "ขึ้นมาอยู่ที่ " : "มาอยู่ที่ "}`,
      strong(`${pct2(ha69)}%`),
    );
    if (counted[4] !== null && pct2(counted[4]) !== pct2(ha69)) {
      note.push(" (หรือ ", strong(`${pct2(all69.pct)}%`), ` เมื่อนับรายข้อครบ ${all69.total} ข้อ)`);
    }
    note.push(" ในปี 2569 ");
  } else if (all69.total) {
    note.push("ผลการบรรลุ KPI ยุทธศาสตร์เมื่อนับรายข้อ ปี 2569 อยู่ที่ ", strong(`${pct2(all69.pct)}%`));
    if (all68.total) note.push(" (ปี 2568 ", strong(`${pct2(all68.pct)}%`), ")");
    note.push(" ");
  }
  const latest = ha69 ?? (all69.total ? all69.pct : null);
  if (latest !== null) {
    note.push(
      latest > HA_STRATEGY_TARGET
        ? "ผ่านเกณฑ์เป้าหมาย HA (>80%)"
        : latest >= HA_STRATEGY_TARGET - 10
          ? "เข้าใกล้เกณฑ์เป้าหมาย HA (>80%)"
          : "ยังต่ำกว่าเกณฑ์เป้าหมาย HA (>80%)",
    );
  }
  const worst = strategies.reduce<StrategyStat | null>(
    (acc, s) => (s.fail > 0 && (!acc || s.fail > acc.fail) ? s : acc),
    null,
  );
  if (worst) {
    const short = worst.chartLabel.join(" ");
    note.push(
      ` โดยจุดเน้นสำคัญคือ KPI ที่ยังไม่ผ่าน ${all69.fail} ข้อ ซึ่งอยู่ใน${short} มากที่สุด (${worst.fail} ข้อ)`,
    );
  }

  return { labels: TREND_LABELS, haReported, counted, haItemFound: Boolean(haItem), note };
}

export function executiveInsights(data: StrategyDashboardData): ExecutiveInsights {
  const all69 = passStats(data.kpi2569);
  const all68 = passStats(data.kpi2568);
  const strategies: StrategyStat[] = data.strat69.map((name, idx) => ({
    idx,
    name,
    chartLabel: strategyChartLabel(name),
    ...passStats(data.kpi2569.filter((k) => k.groupIdx === idx)),
  }));
  const mismatch = summaryMismatch(data.summary69, data.kpi2569, data.strat69.length);
  const passNote = mismatch
    ? `หมายเหตุ: ตารางสรุปท้ายชีตต้นฉบับระบุ ${pct2(mismatch.sumPct)}% (${mismatch.sumPass}/${mismatch.sumTotal} ข้อ)*`
    : `คำนวณอัตโนมัติจากผลรายข้อ (${all69.total} รายการ)`;
  return {
    all69,
    all68,
    strategies,
    failed69: data.kpi2569.filter((k) => k.status === 0),
    haTotal: data.haItems.length,
    ha69Count: data.haItems.filter(hasValue2569).length,
    passNote,
    finance: financeInsight(data),
    trend: trendInsight(data, all69, all68, strategies),
  };
}

// ---------------------------------------------------------------------------
// Align view
// ---------------------------------------------------------------------------

export interface AlignmentCard {
  key: string;
  /** True for a card built from the optional "รหัส HA" column. */
  explicit: boolean;
  domain: string;
  title: string;
  kpiLabel: string;
  kpiVal: string;
  haLabel: string;
  haVal: string;
  insight: string;
}

function present<T>(list: (T | null | undefined)[]): T[] {
  return list.filter((x): x is T => x !== null && x !== undefined);
}

function allExplicit(list: (Kpi | null)[], explicit: Set<string>): boolean {
  return present(list).every((k) => explicit.has(k.code));
}

/** The six standard domain cards, matched by keywords (skips domains fully covered by explicit links). */
export function autoAlignments(data: StrategyDashboardData, explicit: Set<string>): AlignmentCard[] {
  const K = data.kpi2569;
  const H = data.haItems;
  const cards: AlignmentCard[] = [];
  const codes = (list: (Kpi | null)[], sep = ", ") => present(list).map((k) => k.code).join(sep);

  // 1. DM control & DM remission
  const kDmCtrl = findKpi(K, ["ควบคุมระดับน้ำตาล"], "K1");
  const kDmRem = findKpi(K, ["remission rate"], "K4");
  const haDmCtrl = findHa(H, ["คุมน้ำตาลได้ hba1c", "เบาหวานควบคุมระดับน้ำตาล"], "III-3");
  const haDmRem = findHa(H, ["dm remission มี remission rate"], "III-3");
  if ((kDmCtrl || kDmRem) && !(kDmCtrl && kDmRem && explicit.has(kDmCtrl.code) && explicit.has(kDmRem.code))) {
    const kParts = [
      kDmCtrl ? `คุมน้ำตาล ${latestKpiEntry(kDmCtrl).disp}% (${statusWord(kDmCtrl)})` : "",
      kDmRem
        ? `Remission ${latestKpiEntry(kDmRem).disp}% (${statusWord(kDmRem)} เป้า ${fmtTarget(kDmRem.target, [kDmRem.q[3]])})`
        : "",
    ];
    const hParts = [
      haDmCtrl ? `HbA1C <7%: ${haSpan(haDmCtrl).text}` : "",
      haDmRem ? `Remission: ${haSpan(haDmRem).text}` : "",
    ];
    cards.push({
      key: "auto-dm",
      explicit: false,
      domain: `${(kDmCtrl ?? kDmRem)?.groupShort || "ยุทธศาสตร์ที่ 1"} • โรคไม่ติดต่อเรื้อรัง (DM)`,
      title: "การควบคุมระดับน้ำตาลในผู้ป่วยเบาหวาน & DM Remission",
      kpiLabel: `KPI ปี 2569 (${codes([kDmCtrl, kDmRem], " / ")})`,
      kpiVal: kParts.filter(Boolean).join(" | "),
      haLabel: "แนวโน้ม HA 5 ปี (III-3)",
      haVal: hParts.filter(Boolean).join(" | ") || "—",
      insight:
        kDmRem?.status === 1
          ? "ทั้งการควบคุมระดับน้ำตาลและอัตราเบาหวานระยะสงบ (DM Remission) บรรลุเกณฑ์เป้าหมาย สอดคล้องกับแนวโน้มผลลัพธ์ทางคลินิก HA"
          : "การควบคุมระดับน้ำตาลทำได้ตามเกณฑ์ แต่โครงการ DM Remission ยังต้องเร่งทบทวนกระบวนการโภชนบำบัดและติดตามผู้ป่วยรายใหม่อย่างใกล้ชิด",
    });
  }

  // 2. NCD screening & new cases
  const kScrDm = findKpi(K, ["คัดกรองเบาหวาน"], "K22");
  const kScrHt = findKpi(K, ["คัดกรองความดัน"], "K23");
  const kNewDm = findKpi(K, ["ป่วยรายใหม่ของโรคเบาหวาน"], "K24");
  const kNewHt = findKpi(K, ["ป่วยรายใหม่ของโรคความดัน"], "K25");
  const haNewDm = findHa(H, ["อัตราป่วยโรคเบาหวานรายใหม่", "ป่วยรายใหม่ของโรคเบาหวาน"]);
  const haNewHt = findHa(H, ["อัตราป่วยโรคความดันโลหิตสูงรายใหม่", "ป่วยรายใหม่ของโรคความดัน"]);
  if ((kScrDm || kNewDm || kNewHt) && !allExplicit([kScrDm, kScrHt, kNewDm, kNewHt], explicit)) {
    const scr =
      kScrDm || kScrHt
        ? `คัดกรอง DM ${latestKpiEntry(kScrDm).disp}%, HT ${latestKpiEntry(kScrHt).disp}%`
        : "";
    const neu =
      kNewDm || kNewHt
        ? `ป่วยใหม่ DM ${latestKpiEntry(kNewDm).disp} (${statusWord(kNewDm)}), HT ${latestKpiEntry(kNewHt).disp} (${statusWord(kNewHt)})`
        : "";
    const bothPass = (!kNewDm || kNewDm.status === 1) && (!kNewHt || kNewHt.status === 1);
    cards.push({
      key: "auto-ncd",
      explicit: false,
      domain: `${(kNewDm ?? kScrDm)?.groupShort || "ยุทธศาสตร์ที่ 2"} • สุขภาวะเชิงรุกและควบคุมโรคในพื้นที่`,
      title: "การคัดกรองและลดอุบัติการณ์ผู้ป่วยเบาหวาน/ความดันรายใหม่",
      kpiLabel: `KPI ปี 2569 (${codes([kScrDm, kScrHt, kNewDm, kNewHt])})`,
      kpiVal: [scr, neu].filter(Boolean).join(" | "),
      haLabel: "แนวโน้ม HA 5 ปี (II-9 & IV-94)",
      haVal:
        [
          haNewDm ? `ป่วยใหม่ DM: ${haSpan(haNewDm).text}` : "",
          haNewHt ? `HT: ${haSpan(haNewHt).text}` : "",
        ]
          .filter(Boolean)
          .join(" | ") || "—",
      insight: bothPass
        ? "การคัดกรองเชิงรุกครอบคลุมตามเป้าหมายและสามารถชะลออัตราผู้ป่วยรายใหม่ให้อยู่ภายใต้เพดานเกณฑ์ที่กำหนดได้สำเร็จ"
        : "การคัดกรองเชิงรุกทำได้ครอบคลุมสูงเกินเป้าหมาย ส่งผลให้ค้นพบผู้ป่วยรายใหม่เข้าสู่ระบบมากขึ้นและยังสูงกว่าเพดานเป้าหมายต่อแสนประชากร",
    });
  }

  // 3. TB, stroke & EMS
  const kTb = findKpi(K, ["วัณโรคปอดรายใหม่"], "K7");
  const kEms = findKpi(K, ["ฉุกเฉินที่มาด้วย ems"], "K9");
  const kStroke = findKpi(K, ["หลอดเลือดสมอง (stroke", "adl>11"], "K10");
  const haTb = findHa(H, ["รักษาผู้ป่วย tb รายใหม่", "รักษาวัณโรคปอดรายใหม่"], "III-3");
  const haEms = findHa(H, ["ฉุกเฉินที่มาด้วยระบบ ems"], "I-6");
  if ((kTb || kEms || kStroke) && !allExplicit([kTb, kEms, kStroke], explicit)) {
    const kParts = [
      kTb ? `TB สำเร็จ ${latestKpiEntry(kTb).disp}% (${statusWord(kTb)})` : "",
      kStroke ? `Stroke ADL ${latestKpiEntry(kStroke).disp}% (${statusWord(kStroke)})` : "",
      kEms ? `EMS ${latestKpiEntry(kEms).disp}% (${statusWord(kEms)})` : "",
    ];
    cards.push({
      key: "auto-ems",
      explicit: false,
      domain: `${(kTb ?? kEms ?? kStroke)?.groupShort || "ยุทธศาสตร์ที่ 2"} • โรคสำคัญและการแพทย์ฉุกเฉิน`,
      title: "การเข้าถึงบริการฉุกเฉิน EMS, Stroke และการรักษาวัณโรค (TB)",
      kpiLabel: `KPI ปี 2569 (${codes([kTb, kEms, kStroke])})`,
      kpiVal: kParts.filter(Boolean).join(" | "),
      haLabel: "แนวโน้ม HA 5 ปี (I-6 & III-3)",
      haVal:
        [haTb ? `TB สำเร็จ: ${haSpan(haTb).text}` : "", haEms ? `EMS: ${haSpan(haEms).text}` : ""]
          .filter(Boolean)
          .join(" | ") || "—",
      insight:
        kEms?.status === 0
          ? "ผลลัพธ์การรักษาวัณโรคและการฟื้นฟูผู้ป่วย Stroke มีประสิทธิภาพสูง ขณะที่สัดส่วนผู้ป่วยฉุกเฉินระบบ EMS ยังต่ำกว่าเป้าหมาย ควรรณรงค์สายด่วน 1669 ในชุมชน"
          : "ระบบการดูแลผู้ป่วยวัณโรค โรคหลอดเลือดสมอง และการเข้าถึงบริการการแพทย์ฉุกเฉินบรรลุเป้าหมายสอดคล้องกับมาตรฐาน HA",
    });
  }

  // 4. Digital health: telemedicine & HAIT Plus
  const kHait = findKpi(K, ["hait plus"], "K29");
  const kTele = findKpi(K, ["telemedicine"], "K30");
  const haTele = findHa(H, ["telemedicine"], "III-4.3");
  const haSmart = findHa(H, ["smart hospital"], "I-2");
  if ((kHait || kTele) && !allExplicit([kHait, kTele], explicit)) {
    const smartLast = haSpan(haSmart).lastRaw;
    const kParts = [
      kTele ? `Telemedicine ${latestKpiEntry(kTele).disp} ครั้ง (${statusWord(kTele)})` : "",
      kHait ? `HAIT Plus (${statusWord(kHait)} เป้า ${kHait.target})` : "",
    ];
    const hParts = [
      haTele ? `Telemed รพ.–รพ.สต.: ${haSpan(haTele).text}` : "",
      haSmart ? `Smart Hospital: ${smartLast === "" ? "-" : fmtCell(smartLast)}` : "",
    ];
    cards.push({
      key: "auto-digital",
      explicit: false,
      domain: `${(kTele ?? kHait)?.groupShort || "ยุทธศาสตร์ที่ 3"} • ดิจิทัลและนวัตกรรมบริการ`,
      title: "การขยายบริการ Telemedicine และมาตรฐาน HAIT Plus",
      kpiLabel: `KPI ปี 2569 (${codes([kHait, kTele])})`,
      kpiVal: kParts.filter(Boolean).join(" | "),
      haLabel: "แนวโน้ม HA (I-2 & III-4.3 ฌ)",
      haVal: hParts.filter(Boolean).join(" | ") || "—",
      insight:
        kHait?.status === 0
          ? "บริการ Telemedicine เติบโตอย่างก้าวกระโดดตอบโจทย์การเข้าถึงบริการ โดยโจทย์สำคัญถัดไปคือการยกระดับธรรมาภิบาลข้อมูลและความมั่นคงปลอดภัยเพื่อผ่าน HAIT Plus"
          : "การขับเคลื่อนโรงพยาบาลดิจิทัลทั้งด้านบริการ Telemedicine และมาตรฐาน HAIT Plus บรรลุตามเป้าหมายยุทธศาสตร์",
    });
  }

  // 5. Financial recovery, NWC & CMI
  const kFin = findKpi(K, FIN_KPI_KEYWORDS, "K31");
  const kRev = findKpi(K, ["รายได้"], "K32");
  const kNwc = findKpi(K, ["nwc"], "K33");
  const haFin = findHa(H, ["ระดับวิกฤตทางการเงิน", "วิกฤตการณ์ทางการเงิน"]);
  const haCmi = findHa(H, ["อัตราค่า cmi"], "II-5");
  const haCash = findHa(H, ["cash ratio"], "100");
  if ((kFin || kRev || kNwc) && !allExplicit([kFin, kRev, kNwc], explicit)) {
    const kParts = [
      kFin ? `วิกฤตการเงิน ระดับ ${latestKpiEntry(kFin).disp} (${statusWord(kFin)})` : "",
      kRev ? `รายได้>รายจ่าย: ${latestKpiEntry(kRev).disp} (${statusWord(kRev)})` : "",
      kNwc ? `NWC: ${latestKpiEntry(kNwc).disp} (${statusWord(kNwc)})` : "",
    ];
    const hParts = [
      haFin ? `วิกฤตการเงิน: ${haSpan(haFin).text}` : "",
      haCmi ? `CMI: ${haSpan(haCmi).text}` : "",
      haCash ? `Cash Ratio: ${fmtCell(haSpan(haCash).lastRaw)}` : "",
    ];
    cards.push({
      key: "auto-finance",
      explicit: false,
      domain: `${(kFin ?? kRev ?? kNwc)?.groupShort || "ยุทธศาสตร์ที่ 4"} • ความมั่นคงทางการเงินและการบริหารทรัพยากร`,
      title: "การฟื้นฟูสถานะทางการเงิน ค่า CMI และสภาพคล่อง",
      kpiLabel: `KPI ปี 2569 (${codes([kFin, kRev, kNwc])})`,
      kpiVal: kParts.filter(Boolean).join(" | "),
      haLabel: "แนวโน้ม HA 5 ปี (I-2, II-5 & IV-100)",
      haVal: hParts.filter(Boolean).join(" | ") || "—",
      insight:
        "ติดตามความสัมพันธ์ระหว่างการฟื้นฟูสภาพคล่องทางการเงิน (NWC และสัดส่วนรายได้ต่อค่าใช้จ่าย) คู่ขนานกับการพัฒนาคุณภาพเวชระเบียนและค่า CMI ของโรงพยาบาล",
    });
  }

  // 6. Staff happiness & patient satisfaction
  const kHappy = findKpi(K, ["ความสุขของบุคลากร", "happinometer"], "K35");
  const kSat = findKpi(K, ["ความพึงพอใจโดยรวม"], "K36");
  const kComp = findKpi(K, ["ข้อร้องเรียน"], "K37");
  const haOpd = findHa(H, ["ความพึงพอใจโดยรวมของผู้ป่วยนอก"], "I-3");
  const haIpd = findHa(H, ["ความพึงพอใจโดยรวมของผู้ป่วยใน"], "I-3");
  const haEng = findHa(H, ["ความผูกพันของบุคลากร"], "I-5");
  if ((kHappy || kSat || kComp) && !allExplicit([kHappy, kSat, kComp], explicit)) {
    const kParts = [
      kSat ? `พึงพอใจรวม ${latestKpiEntry(kSat).disp}% (${statusWord(kSat)})` : "",
      kHappy ? `ความสุขบุคลากร ${latestKpiEntry(kHappy).disp}% (${statusWord(kHappy)})` : "",
      kComp ? `ร้องเรียน ${latestKpiEntry(kComp).disp} เรื่อง (${statusWord(kComp)})` : "",
    ];
    const hParts = [
      haOpd ? `OPD ${fmtCell(haSpan(haOpd).lastRaw)}%` : "",
      haIpd ? `IPD ${fmtCell(haSpan(haIpd).lastRaw)}%` : "",
      haEng ? `ผูกพันองค์กร ${fmtCell(haSpan(haEng).lastRaw)}%` : "",
    ];
    cards.push({
      key: "auto-people",
      explicit: false,
      domain: `${(kSat ?? kHappy ?? kComp)?.groupShort || "ยุทธศาสตร์ที่ 4"} • บุคลากรและผู้รับบริการ`,
      title: "ดัชนีความสุขบุคลากร (Happinometer) และความพึงพอใจผู้รับบริการ",
      kpiLabel: `KPI ปี 2569 (${codes([kHappy, kSat, kComp])})`,
      kpiVal: kParts.filter(Boolean).join(" | "),
      haLabel: "แนวโน้ม HA 5 ปี (I-3 & I-5)",
      haVal: hParts.filter(Boolean).join(" | ") || "—",
      insight:
        kComp?.status === 0
          ? "ความพึงพอใจของผู้รับบริการและความสุขบุคลากรอยู่ในเกณฑ์ดี แต่ยังพบอุบัติการณ์ข้อร้องเรียนที่ต้องบริหารจัดการเชิงรุกเพื่อลดความเสี่ยงซ้ำ"
          : "ความพึงพอใจของผู้รับบริการและคุณภาพชีวิตการทำงานของบุคลากรบรรลุตามเกณฑ์เป้าหมายทั้งในแผนยุทธศาสตร์และมาตรฐาน HA",
    });
  }

  return cards;
}

export interface AlignInsights {
  cards: AlignmentCard[];
  explicitCount: number;
  /** "K12: \"xyz\"" — link tokens that matched no HA item. */
  unmatchedLinks: string[];
}

/** Explicit cards from data.haLinks (KPI code -> HA reference) followed by the auto domain cards. */
export function alignInsights(data: StrategyDashboardData): AlignInsights {
  const explicitCards: AlignmentCard[] = [];
  const explicit = new Set<string>();
  const unmatchedLinks: string[] = [];

  for (const k of data.kpi2569) {
    const link = data.haLinks[k.code];
    if (!link || !link.trim()) continue;
    explicit.add(k.code);
    const { matched, unmatched } = resolveHaMatches(data.haItems, link);
    for (const u of unmatched) unmatchedLinks.push(`${k.code}: "${u}"`);
    const latest = latestKpiEntry(k);
    const target = fmtTarget(k.target, k.q);

    let haLabel = `รหัสเชื่อมโยง: ${link}`;
    let haVal = "ยังไม่พบตัวชี้วัด HA ที่ตรงกับรหัสที่ระบุ";
    let insight = `ตัวชี้วัด ${k.code} มีสถานะ "${statusWord(k)}" (ค่าล่าสุด ${latest.disp} เทียบเป้าหมาย ${target}) กรุณาตรวจสอบรหัส HA ที่อ้างอิง`;
    if (matched.length) {
      haLabel = `มาตรฐาน HA (${matched.map((m) => m.secName.split(" ")[0]).join(", ")})`;
      haVal = matched.map((m) => `${truncate(m.name, 34)}: ${haSpan(m).text}`).join(" | ");
      const sp = haSpan(matched[0]);
      const trend =
        sp.firstNum !== null && sp.lastNum !== null
          ? sp.lastNum > sp.firstNum
            ? "แนวโน้ม HA 5 ปีปรับตัวเพิ่มขึ้น"
            : sp.lastNum < sp.firstNum
              ? "แนวโน้ม HA 5 ปีปรับตัวลดลง"
              : "แนวโน้ม HA 5 ปีคงที่"
          : "เชื่อมโยงข้อมูลแนวโน้ม HA สำเร็จ";
      insight = `ผลลัพธ์ KPI ล่าสุดอยู่ที่ ${latest.disp} (${statusWord(k)} เทียบเป้า ${target}) โดย${trend} (${sp.text})`;
    }
    explicitCards.push({
      key: `link-${k.code}-${k.idx}`,
      explicit: true,
      domain: `เชื่อมโยงจากคอลัมน์ HA • ${k.groupShort || "KPI"}`,
      title: `${k.code}: ${k.name}`,
      kpiLabel: `KPI ปี 2569 (${k.code} • เป้า ${target})`,
      kpiVal: `${latest.disp} (${statusWord(k)})`,
      haLabel,
      haVal,
      insight,
    });
  }

  return {
    cards: [...explicitCards, ...autoAlignments(data, explicit)],
    explicitCount: explicitCards.length,
    unmatchedLinks,
  };
}

// ---------------------------------------------------------------------------
// Data quality audit
// ---------------------------------------------------------------------------

export interface DataQualityRow {
  source: string;
  finding: RichText;
  recommendation: RichText;
}

function mismatchGroupsText(groups: GroupMismatch[]): string {
  return groups
    .map(
      (g) =>
        `${g.label}${g.codes ? ` (${g.codes})` : ""} ตารางสรุประบุผ่าน ${g.sumPass} ไม่ผ่าน ${g.sumFail} แต่รายข้อพบผ่าน ${g.pass} ไม่ผ่าน ${g.fail}`,
    )
    .join("; ");
}

/** Threshold vs status check of the 2569 KPIs (latest quarter against the target direction). */
export function suspectStatusKpis(kpis: Kpi[]): string[] {
  const out: string[] = [];
  for (const k of kpis) {
    const v = parseNum(latestKpiEntry(k).raw);
    if (v === null || k.status !== 1) continue;
    const t = String(k.target || "").replace(/,/g, "");
    const m = t.match(/-?\d+(\.\d+)?/);
    if (!m) continue;
    let tv = parseFloat(m[0]);
    if (tv > 0 && tv < 1 && !t.includes("%") && v > 1.5) tv *= 100;
    const isLess = /(<|≤|น้อยกว่า|ไม่เกิน|ต่ำกว่า)/.test(t) && !/ไม่น้อยกว่า|ไม่ต่ำกว่า/.test(t);
    const isMore = /(>|≥|มากกว่า|ไม่น้อยกว่า|ไม่ต่ำกว่า|เกิน)/.test(t);
    if (isLess && v > tv) {
      out.push(`${k.code} (ค่าล่าสุด ${v} สูงกว่าเกณฑ์ "${k.target}" แต่ระบุ "ผ่าน")`);
    } else if (isMore && v < tv) {
      out.push(`${k.code} (ค่าล่าสุด ${v} ต่ำกว่าเกณฑ์ "${k.target}" แต่ระบุ "ผ่าน")`);
    }
  }
  return out;
}

const thInt = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });

export function dataQualityAudit(
  data: StrategyDashboardData,
  unmatchedLinks: string[],
): DataQualityRow[] {
  const rows: DataQualityRow[] = [];
  const all69 = passStats(data.kpi2569);
  const all68 = passStats(data.kpi2568);

  // 1. KPI 2569 summary table vs per-row results
  const m69 = summaryMismatch(data.summary69, data.kpi2569, data.strat69.length);
  if (m69) {
    const finding: RichText = [
      `ตารางสรุปท้ายชีตระบุรวมผ่าน ${m69.sumPass}/${m69.sumTotal} ข้อ (`,
      strong(`${pct2(m69.sumPct)}%`),
      `) แต่เมื่อนับรายแถวจริงจากข้อมูล ${all69.total} ข้อ พบ `,
      strong(`ผ่าน ${all69.pass} รายการ ไม่ผ่าน ${all69.fail} รายการ (${pct2(all69.pct)}%)`),
    ];
    if (m69.groups.length) finding.push(` — ${mismatchGroupsText(m69.groups)}`);
    rows.push({
      source: "KPI ปี 2569",
      finding,
      recommendation: [
        "ผูกสูตร ",
        code("COUNTIFS"),
        " อัตโนมัติในชีตสรุปผลแทนการพิมพ์ค่าคงที่ เพื่อลดความคลาดเคลื่อนในการรายงานผลระดับองค์กรและ HA หมวด I-2",
      ],
    });
  }

  // 2. KPI 2568 summary table vs per-row results
  const m68 = summaryMismatch(data.summary68, data.kpi2568, data.goals68.length);
  if (m68) {
    const finding: RichText = [
      `ตารางสรุปท้ายชีตระบุรวมผ่าน ${m68.sumPass}/${m68.sumTotal} ข้อ (${pct2(m68.sumPct)}%) แต่การนับสถานะรายข้อจริงพบ `,
      strong(`ผ่าน ${all68.pass} ข้อ ไม่ผ่าน ${all68.fail} ข้อ`),
    ];
    if (m68.groups.length) finding.push(` — ${mismatchGroupsText(m68.groups)}`);
    rows.push({
      source: "KPI ปี 2568",
      finding,
      recommendation: [
        "สอบทานสถานะสรุปผลรายข้อกับตารางสรุปท้ายปีให้ตรงกัน เพื่อให้ฐานเปรียบเทียบข้ามปี (Baseline) มีความแม่นยำ",
      ],
    });
  }

  // 3. Threshold vs status consistency (2569)
  const suspects = suspectStatusKpis(data.kpi2569);
  if (suspects.length) {
    rows.push({
      source: "เกณฑ์ตัดสิน KPI (ปี 69)",
      finding: [
        "ตรวจพบตัวชี้วัดที่ค่าไตรมาสล่าสุดอาจขัดแย้งกับทิศทางเป้าหมาย: ",
        strong(suspects.join(", ")),
      ],
      recommendation: [
        "กำหนดเกณฑ์ตัดสิน (Threshold Rule) และนิยามว่าใช้ค่าเฉลี่ยสะสมทั้งปีหรือค่าไตรมาส 4 ในการสรุปผลผ่าน/ไม่ผ่านให้ชัดเจน",
      ],
    });
  }

  // 4. KPI vs HA (telemedicine)
  const kTele = findKpi(data.kpi2569, ["telemedicine"], "K30");
  const haTele = findHa(data.haItems, ["telemedicine"], "III-4.3");
  if (kTele && haTele) {
    const kt = parseNum(latestKpiEntry(kTele).raw);
    const ht = parseNum(haTele.years[4]);
    if (kt !== null && ht !== null && kt !== ht) {
      rows.push({
        source: "KPI vs HA (Telemedicine)",
        finding: [
          `จำนวนบริการ Telemedicine ปี 2569 ในชีต KPI (${kTele.code}) ระบุ `,
          strong(`${thInt.format(kt)} ครั้ง`),
          ` ขณะที่ไฟล์ HA (${haTele.secName.split(" ")[0]}) ระบุ `,
          strong(`${thInt.format(ht)} ครั้ง`),
        ],
        recommendation: [
          'แยกนิยามตัวชี้วัดระหว่าง "Telemedicine ทั้งหมดของ รพ." กับ "Telemedicine เชื่อม รพ.สต." ให้ชัดเจนใน Data Dictionary',
        ],
      });
    }
  }

  // 5. "รหัส HA" column tokens that matched nothing
  if (unmatchedLinks.length) {
    rows.push({
      source: "คอลัมน์จับคู่รหัส HA",
      finding: [
        "พบรหัสหรือคำสำคัญในคอลัมน์เชื่อมโยง HA ที่ยังไม่ตรงกับรายการในไฟล์ HA: ",
        strong(unmatchedLinks.join(", ")),
      ],
      recommendation: [
        "ตรวจสอบตัวสะกดหรือใช้รหัสหมวดย่อยมาตรฐาน เช่น ",
        code("I-2"),
        ", ",
        code("III-3: HbA1C"),
        ", ",
        code("78."),
        " เพื่อให้ระบบจับคู่อัตโนมัติได้ครบถ้วน",
      ],
    });
  }

  // 6. Decimal vs percent targets
  const decimal = data.kpi2569.filter((k) => {
    const n = Number(k.target);
    const v = parseNum(latestKpiEntry(k).raw);
    return !Number.isNaN(n) && n > 0 && n < 1 && !String(k.target).includes("%") && v !== null && v > 1.5;
  });
  if (decimal.length) {
    const samples = [...new Set(decimal.map((k) => String(k.target).trim()))].slice(0, 3);
    const finding: RichText = ["พบการบันทึกค่าเป้าหมายแบบทศนิยม (เช่น "];
    samples.forEach((s, i) => finding.push(...(i ? [", ", code(s)] : [code(s)])));
    finding.push(
      ") ผสมกับรูปแบบร้อยละ ใน KPI ปี 2569 จำนวน ",
      strong(`${decimal.length} รายการ`),
      ` (เช่น ${decimal
        .slice(0, 4)
        .map((k) => k.code)
        .join(", ")})`,
    );
    rows.push({
      source: "รูปแบบค่าเป้าหมาย",
      finding,
      recommendation: [
        "กำหนดรูปแบบมาตรฐานเดียวกัน (เช่น ร้อยละ 0–100 พร้อมเครื่องหมายทิศทาง ",
        code("≥"),
        " หรือ ",
        code("≤"),
        ") เพื่อรองรับการประมวลผลอัตโนมัติ",
      ],
    });
  }

  return rows;
}
