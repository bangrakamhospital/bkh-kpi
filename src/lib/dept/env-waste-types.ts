/**
 * Waste section of /dept/env (phase 2, เจ้าหน้าที่รักษาความสะอาด, ERP
 * org_unit ENV_WASTE): paper forms, item lists, disposal register and API
 * contracts. Pure module (no server-only; type-only import of env-types), used by the API,
 * the dashboard and the entry page. Storage: erp.env_daily_record
 * (section "waste") + erp.env_waste_item + erp.env_waste_disposal
 * (migration 008). Definitions: docs/kpi/dept-env.md.
 *
 * Daily forms (one env_daily_record row per form per day):
 *  - general     มูลฝอยทั่วไป: kg morning / afternoon
 *  - infectious  ขยะติดเชื้อ per hospital unit (kg; some units weighed in
 *                three parts: flesh / needle / glass)
 *  - hazard      ขยะอันตราย per item (kg / pieces / lamps) + 2 spare columns
 *  - pcu         ขยะติดเชื้อที่เก็บจาก รพ.สต./คลินิก (every Tuesday) kg per site
 * Disposal register (own table): one row per delivery slip of the contractor.
 */

import type { EnvAccess, EnvRecordWithNames } from "./env-types";

/** Settings page of the waste item lists (ERP admin). */
export const ENV_WASTE_SETTINGS_PATH = "/dept/env/entry/settings";

export const WASTE_FORMS = ["general", "infectious", "hazard", "pcu"] as const;
export type WasteForm = (typeof WASTE_FORMS)[number];

export const WASTE_FORM_LABELS: Record<WasteForm, string> = {
  general: "ขยะทั่วไป",
  infectious: "ขยะติดเชื้อ",
  hazard: "ขยะอันตราย",
  pcu: "ขยะติดเชื้อ รพ.สต./คลินิก",
};

export function isWasteForm(v: unknown): v is WasteForm {
  return typeof v === "string" && (WASTE_FORMS as readonly string[]).includes(v);
}

/** ISO weekday of the external collection round (Tuesday). */
export const PCU_COLLECTION_DOW = 2;

// --- item lists (erp.env_waste_item) ----------------------------------------------

export const WASTE_ITEM_KINDS = ["unit", "hazard", "site", "contractor"] as const;
export type WasteItemKind = (typeof WASTE_ITEM_KINDS)[number];

export const WASTE_ITEM_KIND_LABELS: Record<WasteItemKind, string> = {
  unit: "หน่วยงานที่ชั่งขยะติดเชื้อ",
  hazard: "รายการขยะอันตราย",
  site: "หน่วยบริการภายนอก (เก็บขยะติดเชื้อวันอังคาร)",
  contractor: "ผู้รับกำจัดขยะติดเชื้อ",
};

export const WASTE_UNITS = ["kg", "piece", "lamp"] as const;
export type WasteUnit = (typeof WASTE_UNITS)[number];
export const WASTE_UNIT_LABELS: Record<WasteUnit, string> = { kg: "กก.", piece: "ชิ้น", lamp: "หลอด" };

export const SITE_TYPES = ["pcu", "clinic", "pharmacy", "municipality", "other"] as const;
export type SiteType = (typeof SITE_TYPES)[number];
export const SITE_TYPE_LABELS: Record<SiteType, string> = {
  pcu: "รพ.สต.",
  clinic: "คลินิก",
  pharmacy: "ร้านขายยา",
  municipality: "เทศบาล",
  other: "อื่นๆ",
};

export interface WasteItem {
  id: number;
  kind: WasteItemKind;
  /** Stable key inside the form values (never changes). */
  code: string;
  label: string;
  unit: WasteUnit;
  /** Hospital unit weighed in three parts (flesh / needle / glass). */
  split: boolean;
  siteType: SiteType | null;
  /** Sanity limit of one entered value. */
  valueMax: number;
  sortOrder: number;
  active: boolean;
  version: number;
}

// --- daily forms ------------------------------------------------------------------

export type WasteReading = number | null;

export interface GeneralWasteData {
  /** kg collected in the morning round. */
  morning: WasteReading;
  /** kg collected in the afternoon round. */
  afternoon: WasteReading;
  note: string;
}

export const SPLIT_PARTS = [
  { key: "flesh", label: "เนื้อ" },
  { key: "needle", label: "เข็ม" },
  { key: "glass", label: "แก้ว" },
] as const;
export type SplitPart = (typeof SPLIT_PARTS)[number]["key"];

/** kg of one unit: split units { flesh?, needle?, glass? }, others { total }. Blank parts are omitted. */
export type InfectiousUnitValue = Partial<Record<SplitPart | "total", number>>;

export interface InfectiousWasteData {
  /** unit item code -> kg (units without any value are omitted). */
  units: Record<string, InfectiousUnitValue>;
  note: string;
}

/** One of the two spare columns of the hazardous waste form. */
export interface HazardExtra {
  label: string;
  unit: string;
  amount: WasteReading;
}

export interface HazardWasteData {
  /** hazard item code -> amount in the item's unit (blank omitted). */
  items: Record<string, number>;
  extra: HazardExtra[];
  note: string;
}

export interface PcuWasteData {
  /** site item code -> kg (blank omitted). */
  sites: Record<string, number>;
  note: string;
}

export interface WasteFormData {
  general: GeneralWasteData;
  infectious: InfectiousWasteData;
  hazard: HazardWasteData;
  pcu: PcuWasteData;
}

// --- disposal register (erp.env_waste_disposal) -----------------------------------

/** Public part (dashboard aggregates): no slip numbers, contractor, cost or names. */
export interface WasteDisposalPublic {
  /** "YYYY-MM-DD". */
  day: string;
  weightKg: number;
}

/** Full row (approved login only). */
export interface WasteDisposal extends WasteDisposalPublic {
  id: number;
  bookNo: string;
  docNo: string;
  contractorId: number | null;
  contractor: string;
  /** Baht; null = not entered. */
  amount: number | null;
  note: string;
  version: number;
  updatedAt: string;
  createdByName: string;
  enteredByName: string;
  verifiedByName: string | null;
  verifiedAt: string | null;
  /** The current user is the last editor (cannot verify it). */
  mine: boolean;
}

export const ENV_WASTE_LIMITS = {
  note: 500,
  extraLabel: 60,
  extraUnit: 20,
  extras: 2,
  itemLabel: 120,
  bookNo: 20,
  docNo: 30,
  maxWeightKg: 999_999,
  maxAmount: 99_999_999,
  /** Upper bound an admin may set as value_max. */
  maxValueMax: 999_999,
  /** Max items per kind (keeps forms and payloads small). */
  maxItemsPerKind: 80,
} as const;

/** GET /api/dept/env/waste?month=YYYY-MM (approved login). */
export interface EnvWasteMonthResponse {
  month: string;
  today: string;
  /** Every item (inactive ones too: old records may still use them). */
  items: WasteItem[];
  /** Waste records of the month WITH staff names. */
  records: EnvRecordWithNames[];
  disposals: WasteDisposal[];
  access: EnvAccess;
}

/** GET /api/dept/env/items (approved login). */
export interface EnvWasteItemsResponse {
  items: WasteItem[];
  /** The caller may edit the lists (web-app admin / erp_admin). */
  admin: boolean;
}
