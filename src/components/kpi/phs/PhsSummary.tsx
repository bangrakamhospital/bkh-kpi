import type { LucideIcon } from "lucide-react";
import { CheckCircle2, Clock3, ListChecks, Percent, XCircle } from "lucide-react";
import { EXCELLENCE_LABELS, EXCELLENCE_ORDER } from "@/lib/kpi/phs/registry";
import type { PhsRow, PhsView } from "@/lib/kpi/phs/types";
import { PHS_VIEW_TEXT } from "./phs-format";

interface Tally {
  total: number;
  pass: number;
  fail: number;
  pending: number;
}

/** by "main" = province first, else own result; "hospital" = own result (HOSxP / HDC) first, else province. */
function tally(rows: readonly PhsRow[], by: "main" | "hospital"): Tally {
  const t: Tally = { total: rows.length, pass: 0, fail: 0, pending: 0 };
  for (const r of rows) t[by === "main" ? r.mainStatus : r.status] += 1;
  return t;
}

/** ร้อยละความสำเร็จ = ผ่าน / ทั้งหมด (same rule as the provincial site). */
function successPct(t: Tally): string {
  return t.total > 0 ? ((t.pass / t.total) * 100).toFixed(1) : "0.0";
}

function Card({
  title,
  value,
  sub,
  Icon,
  tone,
}: {
  title: string;
  value: string;
  sub: string;
  Icon: LucideIcon;
  tone: string;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm dark:border-zinc-800">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-zinc-600 dark:text-zinc-400">{title}</p>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tone}`}>
          <Icon aria-hidden="true" className="h-5 w-5" />
        </span>
      </div>
      {/* text-2xl: the one allowed exception (headline numbers of this page). */}
      <p className="mt-1 text-2xl font-bold tabular-nums text-zinc-950 dark:text-zinc-50">{value}</p>
      <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{sub}</p>
    </div>
  );
}

export function PhsSummaryCards({
  rows,
  view = "hospital",
}: {
  rows: readonly PhsRow[];
  view?: PhsView;
}) {
  const own = PHS_VIEW_TEXT[view];
  const t = tally(rows, "main");
  const h = tally(rows, "hospital");
  const byHospital = rows.filter((r) => r.hospitalStatus !== null).length;
  const filled = rows.filter((r) => r.mainSource === "hospital").length;
  const basis = filled > 0 ? `ตามจังหวัด (ยังไม่รายงานใช้${own.own} ${filled} ตัว)` : "ตามจังหวัด";
  // /district: the main status IS the HDC result (the province is a reference figure only).
  const sub = (n: string | number) =>
    view === "district" ? "ตามผล HDC ทั้งอำเภอ" : `${basis} · ตาม${own.own} ${n}`;
  return (
    <section aria-label="สรุปผลตัวชี้วัด" className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
      <Card
        title="ตัวชี้วัดที่เกี่ยวข้อง"
        value={String(t.total)}
        sub={own.ownCount(byHospital)}
        Icon={ListChecks}
        tone="bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300"
      />
      <Card
        title="ผ่านเกณฑ์"
        value={String(t.pass)}
        sub={sub(h.pass)}
        Icon={CheckCircle2}
        tone="bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
      />
      <Card
        title="ไม่ผ่านเกณฑ์"
        value={String(t.fail)}
        sub={sub(h.fail)}
        Icon={XCircle}
        tone="bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
      />
      <Card
        title="รอประเมิน"
        value={String(t.pending)}
        sub={sub(h.pending)}
        Icon={Clock3}
        tone="bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
      />
      <Card
        title="ร้อยละความสำเร็จ"
        value={`${successPct(t)}%`}
        sub={sub(`${successPct(h)}%`)}
        Icon={Percent}
        tone="bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300"
      />
    </section>
  );
}

function ExcellenceCard({ title, t, h, own }: { title: string; t: Tally; h: Tally; own: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-zinc-200 bg-surface p-3 shadow-sm dark:border-zinc-800">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">{title}</p>
        <p className="text-sm font-bold tabular-nums text-brand-700 dark:text-brand-300">{successPct(t)}%</p>
      </div>
      <div
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
        role="presentation"
      >
        <div className="h-full bg-emerald-500" style={{ width: `${successPct(t)}%` }} />
      </div>
      <dl className="mt-2 grid grid-cols-4 gap-1 text-xs">
        <div>
          <dt className="text-zinc-600 dark:text-zinc-400">ทั้งหมด</dt>
          <dd className="font-semibold tabular-nums">{t.total}</dd>
        </div>
        <div>
          <dt className="text-zinc-600 dark:text-zinc-400">ผ่าน</dt>
          <dd className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{t.pass}</dd>
        </div>
        <div>
          <dt className="text-zinc-600 dark:text-zinc-400">ไม่ผ่าน</dt>
          <dd className="font-semibold tabular-nums text-red-700 dark:text-red-400">{t.fail}</dd>
        </div>
        <div>
          <dt className="text-zinc-600 dark:text-zinc-400">รอ</dt>
          <dd className="font-semibold tabular-nums text-amber-700 dark:text-amber-400">{t.pending}</dd>
        </div>
      </dl>
      {(h.pass !== t.pass || h.fail !== t.fail) && (
        <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
          ตาม{own}: ผ่าน {h.pass} · ไม่ผ่าน {h.fail} · {successPct(h)}%
        </p>
      )}
    </div>
  );
}

export function PhsExcellenceSummary({
  rows,
  view = "hospital",
}: {
  rows: readonly PhsRow[];
  view?: PhsView;
}) {
  const own = PHS_VIEW_TEXT[view].own;
  return (
    <section aria-labelledby="phs-excellence" className="space-y-2">
      <h2 id="phs-excellence" className="text-base font-semibold">
        สรุปผลการดำเนินงานตามยุทธศาสตร์ (5 Excellence)
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {EXCELLENCE_ORDER.map((code) => (
          <ExcellenceCard
            key={code}
            title={EXCELLENCE_LABELS[code]}
            t={tally(rows.filter((r) => r.excellence === code), "main")}
            h={tally(rows.filter((r) => r.excellence === code), "hospital")}
            own={own}
          />
        ))}
        <ExcellenceCard title="รวมทั้งหมด" t={tally(rows, "main")} h={tally(rows, "hospital")} own={own} />
      </div>
    </section>
  );
}
