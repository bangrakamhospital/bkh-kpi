import { formatNumber } from "@/components/kpi/format";

export interface RangeDot {
  /** Index of the bucket (x position). */
  index: number;
  /** 0 = first series (reading 1), 1 = second series (reading 2). */
  series: number;
  value: number;
  out: boolean;
}

const SERIES_CLASS = [
  "rounded-full bg-sky-600 dark:bg-sky-400",
  "rounded-sm bg-violet-600 dark:bg-violet-400",
] as const;
const OUT_CLASS = "ring-2 ring-red-600 bg-red-600 dark:bg-red-500 dark:ring-red-400";

/** Tick values: 5 steps from lo to hi. */
function ticksOf(lo: number, hi: number): number[] {
  return [0, 1, 2, 3, 4].map((i) => Math.round((lo + ((hi - lo) / 4) * i) * 1000) / 1000);
}

/**
 * Dot chart with a shaded normal band (server-renderable, no client JS),
 * same frame as StackedBars. One column per bucket (day), up to two dots
 * per column (reading 1 / 2); dots outside the band are red.
 */
export function RangeDotChart({
  labels,
  titles,
  dots,
  normalMin,
  normalMax,
  seriesLabels,
  ariaLabel,
}: {
  labels: string[];
  titles: string[];
  dots: RangeDot[];
  normalMin: number | null;
  normalMax: number | null;
  seriesLabels: readonly string[];
  ariaLabel: string;
}) {
  const values = dots.map((d) => d.value);
  const candidates = [...values, ...(normalMin !== null ? [normalMin] : []), ...(normalMax !== null ? [normalMax] : [])];
  let lo = candidates.length ? Math.min(...candidates) : 0;
  let hi = candidates.length ? Math.max(...candidates) : 1;
  if (hi - lo < 1e-9) {
    lo -= 0.5;
    hi += 0.5;
  }
  const pad = (hi - lo) * 0.1;
  lo = Math.max(0, lo - pad);
  hi += pad;
  const pct = (v: number) => ((v - lo) / (hi - lo)) * 100;
  const ticks = ticksOf(lo, hi);
  const bandBottom = pct(normalMin ?? lo);
  const bandTop = pct(normalMax ?? hi);
  const every = labels.length > 16 ? 5 : 1;
  const n = Math.max(labels.length, 1);

  return (
    <div>
      <ul className="mb-2 flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
        {seriesLabels.map((label, i) => (
          <li key={label} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`h-2.5 w-2.5 ${SERIES_CLASS[i] ?? SERIES_CLASS[0]}`} />
            {label}
          </li>
        ))}
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-4 rounded-sm bg-emerald-200 dark:bg-emerald-900" />
          ช่วงปกติ
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${OUT_CLASS}`} />
          นอกช่วงปกติ
        </li>
      </ul>
      <div role="img" aria-label={ariaLabel} className="flex gap-2">
        <div className="relative h-48 w-12 shrink-0 text-xs text-zinc-600 dark:text-zinc-400">
          {ticks.map((t, i) => (
            <span key={i} className="absolute right-0 translate-y-1/2 tabular-nums" style={{ bottom: `${pct(t)}%` }}>
              {formatNumber(t)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-48 border-b border-zinc-300 dark:border-zinc-700">
            {(normalMin !== null || normalMax !== null) && (
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bg-emerald-100 dark:bg-emerald-950"
                style={{ bottom: `${bandBottom}%`, height: `${Math.max(bandTop - bandBottom, 0.5)}%` }}
              />
            )}
            {ticks.slice(1).map((t, i) => (
              <div
                key={i}
                className="absolute inset-x-0 border-t border-dashed border-zinc-200 dark:border-zinc-800"
                style={{ bottom: `${pct(t)}%` }}
              />
            ))}
            {dots.map((d) => (
              <span
                key={`${d.index}-${d.series}`}
                title={`${titles[d.index] ?? ""} · ${seriesLabels[d.series] ?? ""} ${formatNumber(d.value)}${d.out ? " (นอกช่วงปกติ)" : ""}`}
                className={`absolute h-2 w-2 -translate-x-1/2 translate-y-1/2 ${d.out ? `rounded-full ${OUT_CLASS}` : (SERIES_CLASS[d.series] ?? SERIES_CLASS[0])}`}
                style={{
                  left: `${((d.index + 0.5) / n) * 100 + (d.series === 1 ? 0.6 : d.series === 0 && seriesLabels.length > 1 ? -0.6 : 0)}%`,
                  bottom: `${pct(d.value)}%`,
                }}
              />
            ))}
          </div>
          <div className="mt-1 flex gap-0.5 text-xs text-zinc-600 dark:text-zinc-400">
            {labels.map((l, i) => (
              <span key={titles[i]} className="min-w-0 flex-1 text-center tabular-nums">
                {i % every === 0 || i === labels.length - 1 ? l : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
