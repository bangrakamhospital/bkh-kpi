"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { DISTRICT_TAMBONS } from "@/lib/kpi/district-areas";
import type {
  VulnerableArea,
  VulnerableIndicatorDef,
} from "@/lib/kpi/district-vulnerable-items";
import {
  TAMBON_MAP_ATTRIBUTION,
  TAMBON_MAP_LICENCE_URL,
  TAMBON_MAP_SOURCE_URL,
  TAMBON_MAP_VIEWBOX,
  TAMBON_SHAPES,
} from "@/lib/kpi/sources/district-tambon-shapes";
import {
  classBounds,
  classIndex,
  classLabel,
  countText,
  isSuppressed,
  MAP_CLASSES,
  NEUTRAL_TEXT,
  NO_DATA,
  PARTIAL,
  rateText,
  SUPPRESSED,
  type MapMode,
} from "./vulnerable-format";

const TAMBON_NAME = new Map(DISTRICT_TAMBONS.map((t) => [t.code, t.name]));
const { width: W, height: H } = TAMBON_MAP_VIEWBOX;

/** Diagonal lines of the "ปกปิด" style. */
function HatchPattern({ id }: { id: string }) {
  return (
    <pattern
      id={id}
      width="16"
      height="16"
      patternUnits="userSpaceOnUse"
      patternTransform="rotate(45)"
    >
      <rect width="16" height="16" className="fill-amber-50 dark:fill-zinc-900" />
      <rect width="4" height="16" className="fill-amber-300 dark:fill-amber-800" />
    </pattern>
  );
}

const NO_DATA_FILL = "fill-zinc-300 dark:fill-zinc-700";
const NO_DATA_SWATCH = "bg-zinc-300 dark:bg-zinc-700";
const NO_RATE_FILL = "fill-white dark:fill-zinc-950";
const NO_RATE_SWATCH = "bg-white dark:bg-zinc-950";
const swatchClass =
  "inline-block h-4 w-6 shrink-0 rounded border border-zinc-500 dark:border-zinc-400";

/** Choropleth of the 11 tambons (static shapes, never HDC coordinates). */
export function TambonMap({
  indicator,
  areas,
  mode,
  selected,
  onSelect,
}: {
  indicator: VulnerableIndicatorDef;
  /** Areas of this indicator by area code. */
  areas: ReadonlyMap<string, VulnerableArea>;
  mode: MapMode;
  selected: string;
  onSelect: (tambon: string) => void;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const hatchId = `hatch-${uid}`;
  const legendHatchId = `hatch-legend-${uid}`;
  const [active, setActive] = useState<string | null>(null);

  const valueOf = (a: VulnerableArea | undefined): number | null =>
    a && a.coverage !== "none" ? (mode === "count" ? a.done : a.rate) : null;
  const textOf = (a: VulnerableArea | undefined): string =>
    mode === "count" ? countText(a) : rateText(a);
  const partialNote = (a: VulnerableArea | undefined): string =>
    a?.coverage === "partial" ? ` (${PARTIAL})` : "";

  const shapes = TAMBON_SHAPES.map((s) => ({ ...s, area: areas.get(s.code) }));
  const bounds = classBounds(
    shapes.flatMap((s) => valueOf(s.area) ?? []),
    mode,
  );
  const hasNoRate = shapes.some(
    ({ area }) =>
      !area || (area.coverage !== "none" && area.done !== null && valueOf(area) === null),
  );

  const styleOf = (a: VulnerableArea | undefined) => {
    if (a?.coverage === "none") return { className: NO_DATA_FILL, text: NEUTRAL_TEXT };
    if (a && isSuppressed(a)) {
      return { className: "", fill: `url(#${hatchId})`, text: NEUTRAL_TEXT };
    }
    const v = valueOf(a);
    if (v === null) return { className: NO_RATE_FILL, text: NEUTRAL_TEXT };
    const c = MAP_CLASSES[classIndex(v, bounds)];
    return { className: c.fill, text: c.text };
  };

  const labelOf = (code: string, a: VulnerableArea | undefined) =>
    `ต.${TAMBON_NAME.get(code) ?? code} ${indicator.name}: ${textOf(a)}${
      mode === "count" && valueOf(a) !== null ? ` ${indicator.unit}` : ""
    }${partialNote(a)}`;

  const onKeyDown = (e: KeyboardEvent, code: string) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    onSelect(code);
  };

  // Drawn last so that its outline is not covered by the neighbours.
  const outlined = active ?? selected;
  const outlinedShape = shapes.find((s) => s.code === outlined);
  const readout = active ?? (selected || null);

  return (
    <div>
      <div className="relative mx-auto w-full max-w-2xl">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="group"
          aria-label={`แผนที่รายตำบล: ${indicator.name}`}
          className="block h-auto w-full"
        >
          <defs>
            <HatchPattern id={hatchId} />
          </defs>
          {shapes.map(({ code, d, area }) => {
            const style = styleOf(area);
            return (
              <path
                key={code}
                d={d}
                fill={style.fill}
                role="button"
                tabIndex={0}
                aria-pressed={selected === code}
                aria-label={labelOf(code, area)}
                onClick={() => onSelect(code)}
                onKeyDown={(e) => onKeyDown(e, code)}
                onFocus={() => setActive(code)}
                onBlur={() => setActive(null)}
                onMouseEnter={() => setActive(code)}
                onMouseLeave={() => setActive(null)}
                className={`cursor-pointer stroke-zinc-600 stroke-2 outline-none dark:stroke-zinc-300 ${style.className}`}
              />
            );
          })}
          {outlinedShape && (
            <path
              d={outlinedShape.d}
              aria-hidden="true"
              className="pointer-events-none fill-none stroke-zinc-950 stroke-[6] dark:stroke-white"
            />
          )}
        </svg>
        {/* HTML labels: the text stays 12px whatever the size of the map. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          {shapes.map(({ code, labelX, labelY, area }) => (
            <span
              key={code}
              className={`absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap text-center text-xs leading-4 ${styleOf(area).text}`}
              style={{ left: `${(labelX / W) * 100}%`, top: `${(labelY / H) * 100}%` }}
            >
              <span className="block font-semibold">{TAMBON_NAME.get(code)}</span>
              <span className="hidden tabular-nums sm:block">
                {textOf(area)}
                {area?.coverage === "partial" ? "*" : ""}
              </span>
            </span>
          ))}
        </div>
      </div>

      <p
        aria-live="polite"
        className="mt-2 min-h-5 text-center text-sm font-medium"
      >
        {readout
          ? labelOf(readout, areas.get(readout))
          : "ชี้หรือเลือกตำบลเพื่อดูตัวเลข"}
      </p>

      <ul
        aria-label="คำอธิบายสีและลาย"
        className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs"
      >
        {bounds.map((_, i) => {
          const label = classLabel(i, bounds, mode);
          return (
            label !== null && (
              <li key={i} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className={`${swatchClass} ${MAP_CLASSES[i].swatch}`} />
                {label}
                {mode === "count" ? ` ${indicator.unit}` : ""}
              </li>
            )
          );
        })}
        <li className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" viewBox="0 0 48 32" className={swatchClass}>
            <defs>
              <HatchPattern id={legendHatchId} />
            </defs>
            <rect width="48" height="32" fill={`url(#${legendHatchId})`} />
          </svg>
          {SUPPRESSED}
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`${swatchClass} ${NO_DATA_SWATCH}`} />
          {NO_DATA}
        </li>
        {hasNoRate && (
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`${swatchClass} ${NO_RATE_SWATCH}`} />
            {mode === "rate" ? "ไม่คำนวณอัตรา" : "โหลดข้อมูลไม่ได้"}
          </li>
        )}
        <li>* {PARTIAL} (มีเพียงบางหน่วยที่ส่งข้อมูล)</li>
      </ul>
      <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">
        {TAMBON_MAP_ATTRIBUTION}{" "}
        <a href={TAMBON_MAP_SOURCE_URL} target="_blank" rel="noreferrer" className="underline">
          แหล่งข้อมูล
        </a>{" "}
        ·{" "}
        <a href={TAMBON_MAP_LICENCE_URL} target="_blank" rel="noreferrer" className="underline">
          สัญญาอนุญาต
        </a>
      </p>
    </div>
  );
}
