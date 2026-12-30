/**
 * Environment dashboard (/dept/env): sections, paper forms, form values
 * and API contracts. Pure module (no server-only), used by the API, the
 * dashboard and the entry page. Storage: erp.env_param +
 * erp.env_daily_record (migration 007). Definitions: docs/kpi/dept-env.md.
 *
 * A section = one group of staff with its own editors (ERP org_unit):
 *  - water (phase 1): เจ้าหน้าที่ประปา — water quality, wastewater log,
 *    water meters, pumps
 *  - waste (phase 2): เจ้าหน้าที่รักษาความสะอาด — waste forms
 *    (types: ./env-waste-types.ts)
 */

import { WASTE_FORMS, WASTE_FORM_LABELS, type WasteForm, type WasteFormData } from "./env-waste-types";

export const ENV_DEPT = "env";
export const ENV_PATH = "/dept/env";
export const ENV_ENTRY_PATH = "/dept/env/entry";
/** First fiscal year offered by the dashboard (data entry started in FY 2570). */
export const ENV_MIN_FISCAL_YEAR = 2569;

export const ENV_SECTION_KEYS = ["water", "waste"] as const;
export type EnvSection = (typeof ENV_SECTION_KEYS)[number];

export const WATER_FORMS = ["quality", "wastewater", "meter", "pump"] as const;
export type WaterForm = (typeof WATER_FORMS)[number];
/** Every form of every section. */
export type EnvFormKey = WaterForm | WasteForm;

export interface EnvSectionDef {
  key: EnvSection;
  label: string;
  /** Staff group that fills the forms. */
  editorGroup: string;
  /**
   * erp.org_unit.code of the staff group. ERP `recorder` of that unit =
   * may enter / edit / delete; ERP `unit_head` = also verify (ผู้ควบคุม).
   * Units and grants are created by an admin at /erp/admin (never seeded).
   */
  orgUnitCode: string;
  forms: readonly EnvFormKey[];
  /** false = not built yet (phase 2): the API refuses it. */
  ready: boolean;
}

export const ENV_SECTIONS: Record<EnvSection, EnvSectionDef> = {
  water: {
    key: "water",
    label: "ระบบประปาและบำบัดน้ำเสีย",
    editorGroup: "เจ้าหน้าที่ประปา",
    orgUnitCode: "ENV_WATER",
    forms: WATER_FORMS,
    ready: true,
  },
  waste: {
    key: "waste",
    label: "ขยะมูลฝอย",
    editorGroup: "เจ้าหน้าที่รักษาความสะอาด",
    orgUnitCode: "ENV_WASTE",
    forms: WASTE_FORMS,
    ready: true,
  },
};

export function isEnvSection(v: unknown): v is EnvSection {
  return typeof v === "string" && (ENV_SECTION_KEYS as readonly string[]).includes(v);
}

export const ENV_FORM_LABELS: Record<EnvFormKey, string> = {
  quality: "คุณภาพน้ำ",
  wastewater: "ระบบบำบัดน้ำเสีย",
  meter: "มาตรวัดน้ำ",
  pump: "เครื่องสูบน้ำ",
  ...WASTE_FORM_LABELS,
};

// --- water quality ----------------------------------------------------------------

export interface EnvParam {
  code: string;
  label: string;
  unit: string;
  /** Normal band; null = no bound on that side. */
  normalMin: number | null;
  normalMax: number | null;
  /** Sanity limits of an entered value. */
  valueMin: number;
  valueMax: number;
  readingsPerDay: 1 | 2;
  /** Expected ISO weekdays (1 = Mon .. 7 = Sun); null = every day. */
  scheduleDow: number[] | null;
  version: number;
}

export const QUALITY_SLOTS = ["ครั้งที่ 1 (11:00)", "ครั้งที่ 2 (14:00)"] as const;

export type Reading = number | null;

export interface QualityData {
  /** param code -> one value per slot (length = readingsPerDay). */
  readings: Record<string, Reading[]>;
  note: string;
}

// --- wastewater system daily log --------------------------------------------------

export const EQUIPMENT = [
  { key: "system", label: "ระบบบำบัดน้ำเสีย" },
  { key: "pump", label: "เครื่องสูบน้ำ" },
  { key: "aerator", label: "เครื่องเติมอากาศ" },
  { key: "mixer_ww", label: "เครื่องกวน/ผสมน้ำเสีย" },
  { key: "mixer_chem", label: "เครื่องกวน/ผสมสารเคมี" },
  { key: "sludge_pump", label: "เครื่องสูบตะกอน" },
  { key: "other", label: "อื่นๆ" },
] as const;
export type EquipmentKey = (typeof EQUIPMENT)[number]["key"];
export type EquipmentStatus = "normal" | "abnormal" | null;

export interface Chemical {
  name: string;
  amount: Reading;
  unit: string;
}

export interface WastewaterData {
  /** ปริมาณการใช้ไฟฟ้าของระบบบำบัดน้ำเสีย (หน่วย, kWh). */
  electricity: Reading;
  /** ปริมาณน้ำใช้ในทุกกิจกรรม (ลบ.ม.). */
  waterUsed: Reading;
  /** ปริมาณน้ำเสียที่เข้าระบบบำบัด (ลบ.ม.). */
  wastewaterIn: Reading;
  /** การระบายน้ำทิ้งจากระบบ. */
  discharge: "yes" | "no" | null;
  chemicals: Chemical[];
  equipment: Record<EquipmentKey, EquipmentStatus>;
  /** Name of the "อื่นๆ" equipment. */
  otherEquipment: string;
  /** ปริมาณตะกอนส่วนเกินที่นำไปกำจัด (ลบ.ม.). */
  sludge: Reading;
  /** ปัญหาอุปสรรคและแนวทางแก้ไข. */
  problems: string;
}

// --- water meters -----------------------------------------------------------------

export const METERS = [
  { key: "opd", label: "มาตร 1 OPD" },
  { key: "wastewater", label: "มาตร 2 น้ำเสีย" },
  { key: "ward", label: "มาตร 3 วอร์ด" },
] as const;
export type MeterKey = (typeof METERS)[number]["key"];

export interface MeterData {
  /** Meter reading (cumulative). */
  readings: Record<MeterKey, Reading>;
  /** Meter replaced / rolled over since the previous reading: usage counted from 0. */
  reset: Record<MeterKey, boolean>;
  note: string;
}

// --- pumps ------------------------------------------------------------------------

export const PUMPS = [
  { key: "tower", label: "เครื่องสูบน้ำขึ้นหอถังสูง" },
  { key: "submersible", label: "เครื่องสูบน้ำบาดาล (ซับเมอร์ส)" },
] as const;
export type PumpKey = (typeof PUMPS)[number]["key"];

export interface PumpEntry {
  /** "HH:MM" (24 h). */
  on: string | null;
  off: string | null;
  /** Voltage of phases 1 / 2 / 3 (V). */
  v1: Reading;
  v2: Reading;
  v3: Reading;
}

export interface PumpData {
  pumps: Record<PumpKey, PumpEntry>;
  note: string;
}

// --- records ----------------------------------------------------------------------

export interface EnvFormData extends WasteFormData {
  quality: QualityData;
  wastewater: WastewaterData;
  meter: MeterData;
  pump: PumpData;
}

interface RecordBase {
  id: number;
  section: EnvSection;
  /** "YYYY-MM-DD". */
  day: string;
  version: number;
  /** ISO 8601. */
  updatedAt: string;
  verified: boolean;
}

/** Record without staff names (public dashboard). */
export type EnvRecord = {
  [F in EnvFormKey]: RecordBase & { form: F; data: EnvFormData[F] };
}[EnvFormKey];

export interface EnvStaffNames {
  /** ผู้บันทึก (first entry). */
  createdByName: string;
  /** Last editor. */
  enteredByName: string;
  /** ผู้ควบคุม (sign-off), null = not verified. */
  verifiedByName: string | null;
  verifiedAt: string | null;
  /** The current user is the last editor (cannot verify it). */
  mine: boolean;
}

/** Record with staff names (logged-in users only). */
export type EnvRecordWithNames = EnvRecord & EnvStaffNames;

/** Last meter reading before a period (usage of the first day). */
export type PriorMeterReadings = Record<MeterKey, { day: string; reading: number } | null>;

export interface EnvAccess {
  /** enter / edit / delete. */
  edit: boolean;
  /** verify (ผู้ควบคุม). */
  verify: boolean;
  /** edit the parameter ranges (ERP admin). */
  admin: boolean;
}

/** GET /api/dept/env/records?section=water&month=YYYY-MM */
export interface EnvMonthResponse {
  section: EnvSection;
  month: string;
  today: string;
  params: EnvParam[];
  records: EnvRecordWithNames[];
  priorMeters: PriorMeterReadings;
  access: EnvAccess;
}

export const ENV_LIMITS = {
  note: 500,
  problems: 1000,
  chemicalName: 80,
  chemicalUnit: 20,
  chemicals: 6,
  otherEquipment: 80,
  /** Max of a quantity (kWh, m³, meter reading). */
  maxQuantity: 99_999_999,
  maxVoltage: 1000,
} as const;
