import "server-only";

import { erpQuery, type Queryable } from "@/lib/erp/db";
import { asObject, bad, decimal, text } from "@/lib/erp/validate";
import {
  ENV_WASTE_LIMITS,
  SPLIT_PARTS,
  type HazardExtra,
  type InfectiousUnitValue,
  type WasteForm,
  type WasteFormData,
  type WasteItem,
  type WasteItemKind,
  type WasteReading,
  type WasteUnit,
} from "./env-waste-types";

/**
 * Item lists of the waste section (erp.env_waste_item, migration 008) and
 * the strict parsers of the four daily waste forms. Kept apart from
 * env-waste.ts so that env.ts (generic record API) can parse waste forms
 * without an import cycle.
 *
 * Keys allowed in a form = codes of ACTIVE items of the kind, plus the
 * codes already present in the record being edited (an item deactivated
 * later never makes an old record uneditable). Unknown keys -> 400.
 */

interface ItemDb {
  id: number;
  kind: WasteItemKind;
  code: string;
  label: string;
  unit: WasteUnit;
  split: boolean;
  site_type: WasteItem["siteType"];
  value_max: number;
  sort_order: number;
  active: boolean;
  version: number;
}

export const ITEM_COLUMNS = `id, kind, code, label, unit, split, site_type, value_max, sort_order, active, version`;

export const toItem = (r: ItemDb): WasteItem => ({
  id: r.id,
  kind: r.kind,
  code: r.code,
  label: r.label,
  unit: r.unit,
  split: r.split,
  siteType: r.site_type,
  valueMax: r.value_max,
  sortOrder: r.sort_order,
  active: r.active,
  version: r.version,
});

export type { ItemDb as WasteItemDb };

/** Every item (active and inactive), in display order. */
export async function loadWasteItems(tx?: Queryable): Promise<WasteItem[]> {
  const sql = `SELECT ${ITEM_COLUMNS} FROM env_waste_item ORDER BY kind, sort_order, label, id`;
  const rows = tx ? await tx.query<ItemDb>(sql) : await erpQuery<ItemDb>(sql);
  return rows.map(toItem);
}

// --- form parsers -----------------------------------------------------------------

function reading(value: unknown, label: string, max: number, scale = 3): WasteReading {
  if (value === null || value === undefined) return null;
  return decimal(value, label, { scale, min: 0, max }).value;
}

/** Codes allowed for a kind: active items + codes already in the previous values. */
function allowedItems(items: WasteItem[], kind: WasteItemKind, previousKeys: string[]): Map<string, WasteItem> {
  const prev = new Set(previousKeys);
  return new Map(items.filter((i) => i.kind === kind && (i.active || prev.has(i.code))).map((i) => [i.code, i]));
}

const keysOf = (v: unknown): string[] => (v && typeof v === "object" && !Array.isArray(v) ? Object.keys(v) : []);
const prevField = (previous: unknown, field: string): unknown =>
  previous && typeof previous === "object" ? (previous as Record<string, unknown>)[field] : undefined;

const MAX_GENERAL_KG = 100_000;
const note = (v: unknown) => text(v, "หมายเหตุ", { max: ENV_WASTE_LIMITS.note, multiline: true });

function parseGeneral(raw: unknown): WasteFormData["general"] {
  const body = asObject(raw, ["morning", "afternoon", "note"], "ข้อมูลขยะทั่วไป");
  return {
    morning: reading(body.morning, "ขยะทั่วไป รอบเช้า", MAX_GENERAL_KG),
    afternoon: reading(body.afternoon, "ขยะทั่วไป รอบบ่าย", MAX_GENERAL_KG),
    note: note(body.note),
  };
}

function parseInfectious(raw: unknown, items: WasteItem[], previous: unknown): WasteFormData["infectious"] {
  const body = asObject(raw, ["units", "note"], "ข้อมูลขยะติดเชื้อ");
  const allowed = allowedItems(items, "unit", keysOf(prevField(previous, "units")));
  const unitsRaw = asObject(body.units ?? {}, [...allowed.keys()], "หน่วยงาน");
  const units: Record<string, InfectiousUnitValue> = {};
  for (const [code, item] of allowed) {
    const v = unitsRaw[code];
    if (v === undefined || v === null) continue;
    const out: InfectiousUnitValue = {};
    if (item.split) {
      const o = asObject(v, SPLIT_PARTS.map((p) => p.key), item.label);
      for (const p of SPLIT_PARTS) {
        const n = reading(o[p.key], `${item.label} (${p.label})`, item.valueMax);
        if (n !== null) out[p.key] = n;
      }
    } else {
      const o = asObject(v, ["total"], item.label);
      const n = reading(o.total, item.label, item.valueMax);
      if (n !== null) out.total = n;
    }
    if (Object.keys(out).length > 0) units[code] = out;
  }
  return { units, note: note(body.note) };
}

function parseHazard(raw: unknown, items: WasteItem[], previous: unknown): WasteFormData["hazard"] {
  const body = asObject(raw, ["items", "extra", "note"], "ข้อมูลขยะอันตราย");
  const allowed = allowedItems(items, "hazard", keysOf(prevField(previous, "items")));
  const itemsRaw = asObject(body.items ?? {}, [...allowed.keys()], "รายการขยะอันตราย");
  const values: Record<string, number> = {};
  for (const [code, item] of allowed) {
    // pieces / lamps are whole numbers
    const n = reading(itemsRaw[code], item.label, item.valueMax, item.unit === "kg" ? 3 : 0);
    if (n !== null) values[code] = n;
  }
  const extraRaw = body.extra ?? [];
  if (!Array.isArray(extraRaw) || extraRaw.length > ENV_WASTE_LIMITS.extras) {
    bad(`รายการเพิ่มเติมได้ไม่เกิน ${ENV_WASTE_LIMITS.extras} รายการ`);
  }
  const extra: HazardExtra[] = [];
  for (const x of extraRaw) {
    const o = asObject(x, ["label", "unit", "amount"], "รายการเพิ่มเติม");
    const label = text(o.label, "ชื่อรายการเพิ่มเติม", { max: ENV_WASTE_LIMITS.extraLabel });
    const unit = text(o.unit, "หน่วยของรายการเพิ่มเติม", { max: ENV_WASTE_LIMITS.extraUnit });
    const amount = reading(o.amount, label || "รายการเพิ่มเติม", MAX_GENERAL_KG);
    if (!label && amount === null) continue;
    if (!label) bad("กรุณากรอกชื่อรายการเพิ่มเติม");
    extra.push({ label, unit, amount });
  }
  return { items: values, extra, note: note(body.note) };
}

function parsePcu(raw: unknown, items: WasteItem[], previous: unknown): WasteFormData["pcu"] {
  const body = asObject(raw, ["sites", "note"], "ข้อมูลขยะติดเชื้อ รพ.สต./คลินิก");
  const allowed = allowedItems(items, "site", keysOf(prevField(previous, "sites")));
  const sitesRaw = asObject(body.sites ?? {}, [...allowed.keys()], "หน่วยบริการ");
  const sites: Record<string, number> = {};
  for (const [code, item] of allowed) {
    const n = reading(sitesRaw[code], item.label, item.valueMax);
    if (n !== null) sites[code] = n;
  }
  return { sites, note: note(body.note) };
}

/**
 * Strict parse of one waste form. `items` = every item (loadWasteItems);
 * `previous` = the values of the record being edited (undefined on create).
 */
export function parseWasteData(
  form: WasteForm,
  raw: unknown,
  items: WasteItem[],
  previous?: unknown,
): WasteFormData[WasteForm] {
  switch (form) {
    case "general":
      return parseGeneral(raw);
    case "infectious":
      return parseInfectious(raw, items, previous);
    case "hazard":
      return parseHazard(raw, items, previous);
    case "pcu":
      return parsePcu(raw, items, previous);
  }
}
