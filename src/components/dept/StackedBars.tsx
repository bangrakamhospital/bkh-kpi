import { formatNumber } from "@/components/kpi/format";
import { SUPPRESSED } from "./format";

export interface BarSeries {
  label: string;
  /** Tailwind bg classes (light + dark). */
  colorClass: string;
  /** One value per bucket; null = suppressed (drawn as an empty, hatched slot). */
  values: (number | null)[];
}

/** Round max up to a "nice" value divisible by 4 (4 clean gridlines). */
function niceMax(max: number): number {
  if (max <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(max / 4));
  const raw = max / 4 / step;
  const nice = raw <= 1 ? 1 : raw <= 2 ? 2 : raw <= 5 ? 5 : 10;
  return nice * step * 4;
}

/**
 * Stacked bar chart (server-renderable, no client JS), same look as the
 * hourly chart of the overview page. `format` formats values (counts by
 * default, e.g. formatBaht for money).
 */
export function StackedBars({
  labels,
  titles,
  series,
  ariaLabel,
  format = formatNumber,
}: {
  /** Short x-axis label per bucket. */
  labels: string[];
  /** Full bucket name (tooltip). */
  titles: string[];
  series: BarSeries[];
  ariaLabel: string;
  format?: (n: number) => string;
}) {
  const totals = labels.map((_, i) => series.reduce((s, x) => s + (x.values[i] ?? 0), 0));
  const top = niceMax(Math.max(0, ...totals));
  const ticks = [0, 1, 2, 3, 4].map((i) => (top / 4) * i);
  const every = labels.length > 16 ? 5 : 1;

  return (
    <div>
      {series.length > 1 && (
        <ul className="mb-2 flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
          {series.map((s) => (
            <li key={s.label} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${s.colorClass}`} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div role="img" aria-label={ariaLabel} className="flex gap-2">
        <div className="relative h-48 w-14 shrink-0 text-xs text-zinc-600 dark:text-zinc-400">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute right-0 translate-y-1/2 tabular-nums"
              style={{ bottom: `${(t / top) * 100}%` }}
            >
              {format(t)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-48 border-b border-zinc-300 dark:border-zinc-700">
            {ticks.slice(1).map((t) => (
              <div
                key={t}
                className="absolute inset-x-0 border-t border-dashed border-zinc-200 dark:border-zinc-800"
                style={{ bottom: `${(t / top) * 100}%` }}
              />
            ))}
            <div className="absolute inset-0 flex items-end gap-0.5">
              {labels.map((_, i) => {
                const parts = series.map((s) => `${s.label} ${s.values[i] === null ? SUPPRESSED : format(s.values[i] ?? 0)}`);
                const anySuppressed = series.some((s) => s.values[i] === null);
                return (
                  <div
                    key={titles[i]}
                    title={`${titles[i]} · ${parts.join(" · ")}`}
                    className="flex h-full min-w-0 flex-1 flex-col-reverse"
                  >
                    {series.map((s) =>
                      (s.values[i] ?? 0) > 0 ? (
                        <div
                          key={s.label}
                          className={`w-full first:rounded-none last:rounded-t-sm ${s.colorClass}`}
                          style={{ height: `${((s.values[i] ?? 0) / top) * 100}%` }}
                        />
                      ) : null,
                    )}
                    {anySuppressed && (
                      <div
                        aria-hidden="true"
                        className="h-1.5 w-full rounded-t-sm bg-[repeating-linear-gradient(45deg,var(--color-zinc-300)_0_2px,transparent_2px_4px)] dark:bg-[repeating-linear-gradient(45deg,var(--color-zinc-600)_0_2px,transparent_2px_4px)]"
                      />
                    )}
                  </div>
                );
              })}
            </div>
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
