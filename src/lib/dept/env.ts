import "server-only";

import { erpAudit } from "@/lib/erp/audit";
import { ErpDbError, erpQuery, withErpTransaction, type Queryable } from "@/lib/erp/db";
import { ErpError, isErpAdmin, type ErpActor } from "@/lib/erp/gate";
import { parseIdempotencyKey } from "@/lib/erp/idempotency";
import { asObject, bad, bool, decimal, isoDate, text } from "@/lib/erp/validate";
import { todayIsoDate } from "@/lib/kpi/fiscal-year";
import { isTime } from "./env-calc";
import {
  ENV_LIMITS,
  ENV_SECTIONS,
  EQUIPMENT,
  METERS,
  PUMPS,
  isEnvSection,
  type Chemical,
  type EnvAccess,
  type EnvFormData,
  type EnvFormKey,
  type EnvParam,
  type EnvRecord,
  type EnvRecordWithNames,
  type EnvSection,
  type EquipmentKey,
  type EquipmentStatus,
  type MeterKey,
  type PriorMeterReadings,
  type PumpEntry,
  type PumpKey,
  type Reading,
} from "./env-types";
import { loadWasteItems, parseWasteData } from "./env-waste-items";
import { isWasteForm, type WasteItem } from "./env-waste-types";

/**
 * Manual daily logs of the environment dashboard (/dept/env), stored in
 * erp.env_daily_record + erp.env_param (migration 007). Same database,
 * gate, validation and audit as the ERP / dept expenses (src/lib/erp/*,
 * src/lib/dept/expense.ts).
 *
 * Permissions per section (server-side only; ERP roles re-read by erpGate
 * on every request, the section's org_unit resolved on every check):
 *  - aggregates: public (the dashboard reads them without login)
 *  - records with staff names: any approved login (GET API / login part
 *    of the dashboard)
 *  - enter / edit / delete: web-app admin, erp_admin, or ERP `recorder` /
 *    `unit_head` of the section's ACTIVE org_unit (water: "ENV_WATER")
 *  - verify (ผู้ควบคุม): web-app admin, erp_admin, or `unit_head` of that
 *    unit; never the last editor of the record (segregation of duties)
 *  - parameter ranges: web-app admin / erp_admin
 * Every change writes erp.audit_log in the same transaction (entity
 * "env_daily_record" / "env_param"; detail = section, form, day, version,
 * changed field names; free text only as present flags).
 */

// --- access ---------------------------------------------------------------------

async function sectionUnitId(section: EnvSection, tx?: Queryable): Promise<number | null> {
  const sql = `SELECT id FROM org_unit WHERE code = $1 AND active`;
  const params = [ENV_SECTIONS[section].orgUnitCode];
  const [row] = tx ? await tx.query<{ id: number }>(sql, params) : await erpQuery<{ id: number }>(sql, params);
  return row?.id ?? null;
}

export async function envAccess(a: ErpActor, section: EnvSection, tx?: Queryable): Promise<EnvAccess> {
  if (isErpAdmin(a)) return { edit: true, verify: true, admin: true };
  const unitRoles = a.roles.filter((r) => (r.role === "recorder" || r.role === "unit_head") && r.orgUnitId !== null);
  if (unitRoles.length === 0) return { edit: false, verify: false, admin: false };
  const unitId = await sectionUnitId(section, tx);
  if (unitId === null) return { edit: false, verify: false, admin: false };
  const mine = unitRoles.filter((r) => r.orgUnitId === unitId);
  return {
    edit: mine.length > 0,
    verify: mine.some((r) => r.role === "unit_head"),
    admin: false,
  };
}

const NO_EDIT = (s: EnvSection) =>
  `ไม่มีสิทธิ์บันทึกข้อมูล${ENV_SECTIONS[s].label} (ต้องเป็น${ENV_SECTIONS[s].editorGroup}ที่ได้รับสิทธิ์ หรือผู้ดูแล ERP)`;
const NO_VERIFY = "ไม่มีสิทธิ์ยืนยันในฐานะผู้ควบคุม (ต้องเป็นหัวหน้าหน่วยงานของกลุ่มนี้ หรือผู้ดูแล ERP)";

async function requireEdit(a: ErpActor, section: EnvSection, tx?: Queryable): Promise<void> {
  if (!(await envAccess(a, section, tx)).edit) throw new ErpError(403, NO_EDIT(section), "no_permission");
}

/** Cheap pre-check before any lookup. */
function requireSomeEdit(a: ErpActor): void {
  if (!isErpAdmin(a) && !a.roles.some((r) => r.role === "recorder" || r.role === "unit_head")) {
    throw new ErpError(403, "ไม่มีสิทธิ์บันทึกข้อมูลสิ่งแวดล้อม", "no_permission");
  }
}

// --- parsing --------------------------------------------------------------------

export function parseSection(value: unknown): EnvSection {
  if (!isEnvSection(value) || !ENV_SECTIONS[value].ready) bad("กลุ่มข้อมูลไม่ถูกต้อง หรือยังไม่เปิดใช้งาน");
  return value;
}

function parseForm(section: EnvSection, value: unknown): EnvFormKey {
  const forms = ENV_SECTIONS[section].forms as readonly string[];
  if (typeof value !== "string" || !forms.includes(value)) bad("แบบฟอร์มไม่ถูกต้อง");
  return value as EnvFormKey;
}

/** "YYYY-MM" between 2015-01 and 2100-12. */
export function parseEnvMonth(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) bad("เดือนไม่ถูกต้อง (รูปแบบ YYYY-MM ค.ศ.)");
  if (value < "2015-01" || value > "2100-12") bad("เดือนอยู่นอกช่วงที่รองรับ");
  return value;
}

function parseDay(value: unknown, today = todayIsoDate()): string {
  const day = isoDate(value, "วันที่");
  if (day === null) bad("กรุณาระบุวันที่");
  if (day < "2015-01-01") bad("วันที่อยู่นอกช่วงที่รองรับ");
  if (day > today) bad("บันทึกล่วงหน้าไม่ได้ (วันที่ต้องไม่เกินวันนี้)");
  return day;
}

function parseVersion(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) bad("version ไม่ถูกต้อง");
  return value;
}

function reading(value: unknown, label: string, min: number, max: number): Reading {
  if (value === null || value === undefined) return null;
  return decimal(value, label, { scale: 3, min, max }).value;
}

const quantity = (value: unknown, label: string) => reading(value, label, 0, ENV_LIMITS.maxQuantity);

function parseQuality(raw: unknown, params: EnvParam[]): EnvFormData["quality"] {
  const body = asObject(raw, ["readings", "note"], "ข้อมูลคุณภาพน้ำ");
  const allowed = params.map((p) => p.code);
  const readingsRaw = asObject(body.readings ?? {}, allowed, "ค่าคุณภาพน้ำ");
  const readings: Record<string, Reading[]> = {};
  for (const p of params) {
    const v = readingsRaw[p.code];
    if (v === undefined || v === null) continue;
    if (!Array.isArray(v) || v.length !== p.readingsPerDay) bad(`${p.label}: จำนวนค่าไม่ถูกต้อง`);
    const values = v.map((x, i) => reading(x, `${p.label} ครั้งที่ ${i + 1}`, p.valueMin, p.valueMax));
    if (values.some((x) => x !== null)) readings[p.code] = values;
  }
  return { readings, note: text(body.note, "หมายเหตุ", { max: ENV_LIMITS.note, multiline: true }) };
}

function parseStatus(value: unknown, label: string): EquipmentStatus {
  if (value === null || value === undefined) return null;
  if (value !== "normal" && value !== "abnormal") bad(`${label}ไม่ถูกต้อง`);
  return value;
}

function parseWastewater(raw: unknown): EnvFormData["wastewater"] {
  const body = asObject(
    raw,
    ["electricity", "waterUsed", "wastewaterIn", "discharge", "chemicals", "equipment", "otherEquipment", "sludge", "problems"],
    "ข้อมูลระบบบำบัดน้ำเสีย",
  );
  if (body.discharge !== null && body.discharge !== undefined && body.discharge !== "yes" && body.discharge !== "no") {
    bad("การระบายน้ำทิ้งไม่ถูกต้อง");
  }
  const chemRaw = body.chemicals ?? [];
  if (!Array.isArray(chemRaw) || chemRaw.length > ENV_LIMITS.chemicals) {
    bad(`สารเคมีได้ไม่เกิน ${ENV_LIMITS.chemicals} รายการ`);
  }
  const chemicals: Chemical[] = [];
  for (const c of chemRaw) {
    const o = asObject(c, ["name", "amount", "unit"], "สารเคมี");
    const name = text(o.name, "ชื่อสารเคมี", { max: ENV_LIMITS.chemicalName });
    const amount = quantity(o.amount, "ปริมาณสารเคมี");
    const unit = text(o.unit, "หน่วยสารเคมี", { max: ENV_LIMITS.chemicalUnit });
    if (!name && amount === null) continue;
    if (!name) bad("กรุณากรอกชื่อสารเคมี");
    chemicals.push({ name, amount, unit });
  }
  const eqRaw = asObject(body.equipment ?? {}, EQUIPMENT.map((e) => e.key), "การทำงานของระบบ");
  const equipment = Object.fromEntries(
    EQUIPMENT.map((e) => [e.key, parseStatus(eqRaw[e.key], e.label)]),
  ) as Record<EquipmentKey, EquipmentStatus>;
  const otherEquipment = text(body.otherEquipment, "ชื่ออุปกรณ์อื่นๆ", { max: ENV_LIMITS.otherEquipment });
  if (equipment.other !== null && !otherEquipment) bad("กรุณาระบุชื่ออุปกรณ์ “อื่นๆ”");
  return {
    electricity: quantity(body.electricity, "ปริมาณการใช้ไฟฟ้า"),
    waterUsed: quantity(body.waterUsed, "ปริมาณน้ำใช้"),
    wastewaterIn: quantity(body.wastewaterIn, "ปริมาณน้ำเสียเข้าระบบ"),
    discharge: (body.discharge ?? null) as "yes" | "no" | null,
    chemicals,
    equipment,
    otherEquipment,
    sludge: quantity(body.sludge, "ปริมาณตะกอนส่วนเกิน"),
    problems: text(body.problems, "ปัญหาอุปสรรค", { max: ENV_LIMITS.problems, multiline: true }),
  };
}

function parseMeter(raw: unknown): EnvFormData["meter"] {
  const body = asObject(raw, ["readings", "reset", "note"], "ข้อมูลมาตรวัดน้ำ");
  const keys = METERS.map((m) => m.key);
  const r = asObject(body.readings ?? {}, keys, "เลขมาตร");
  const z = asObject(body.reset ?? {}, keys, "มาตรเริ่มใหม่");
  const readings = Object.fromEntries(METERS.map((m) => [m.key, quantity(r[m.key], m.label)])) as Record<MeterKey, Reading>;
  const reset = Object.fromEntries(
    METERS.map((m) => [m.key, z[m.key] === undefined ? false : bool(z[m.key], `${m.label} มาตรเริ่มใหม่`)]),
  ) as Record<MeterKey, boolean>;
  for (const m of METERS) if (reset[m.key] && readings[m.key] === null) bad(`${m.label}: ทำเครื่องหมายมาตรเริ่มใหม่ต้องกรอกเลขมาตร`);
  return { readings, reset, note: text(body.note, "หมายเหตุ", { max: ENV_LIMITS.note, multiline: true }) };
}

function parsePumpEntry(raw: unknown, label: string): PumpEntry {
  const o = asObject(raw ?? {}, ["on", "off", "v1", "v2", "v3"], label);
  const time = (v: unknown, what: string) => {
    if (v === null || v === undefined || v === "") return null;
    if (!isTime(v)) bad(`${label} ${what}ไม่ถูกต้อง (HH:MM)`);
    return v;
  };
  const volt = (v: unknown, phase: number) => reading(v, `${label} แรงดันเฟส ${phase}`, 0, ENV_LIMITS.maxVoltage);
  return { on: time(o.on, "เวลาเปิด"), off: time(o.off, "เวลาปิด"), v1: volt(o.v1, 1), v2: volt(o.v2, 2), v3: volt(o.v3, 3) };
}

function parsePump(raw: unknown): EnvFormData["pump"] {
  const body = asObject(raw, ["pumps", "note"], "ข้อมูลเครื่องสูบน้ำ");
  const p = asObject(body.pumps ?? {}, PUMPS.map((x) => x.key), "เครื่องสูบน้ำ");
  const pumps = Object.fromEntries(PUMPS.map((x) => [x.key, parsePumpEntry(p[x.key], x.label)])) as Record<PumpKey, PumpEntry>;
  return { pumps, note: text(body.note, "หมายเหตุ", { max: ENV_LIMITS.note, multiline: true }) };
}

function parseData(
  form: EnvFormKey,
  raw: unknown,
  params: EnvParam[],
  wasteItems: WasteItem[] = [],
  previous?: unknown,
): EnvFormData[EnvFormKey] {
  // waste forms (phase 2): src/lib/dept/env-waste-items.ts
  if (isWasteForm(form)) return parseWasteData(form, raw, wasteItems, previous);
  switch (form) {
    case "quality":
      return parseQuality(raw, params);
    case "wastewater":
      return parseWastewater(raw);
    case "meter":
      return parseMeter(raw);
    case "pump":
      return parsePump(raw);
  }
}

export interface CreateInput {
  section: EnvSection;
  form: EnvFormKey;
  day: string;
  data: EnvFormData[EnvFormKey];
  idempotencyKey: string;
}

export async function parseCreateBody(raw: unknown): Promise<CreateInput> {
  const body = asObject(raw, ["section", "form", "day", "data", "idempotencyKey"]);
  const section = parseSection(body.section);
  const form = parseForm(section, body.form);
  const params = form === "quality" ? await loadEnvParams(section) : [];
  const wasteItems = isWasteForm(form) ? await loadWasteItems() : [];
  return {
    section,
    form,
    day: parseDay(body.day),
    idempotencyKey: parseIdempotencyKey(body.idempotencyKey),
    data: parseData(form, body.data, params, wasteItems),
  };
}

/** Body of PATCH: data is parsed later against the record's form. */
export function parseUpdateBody(raw: unknown): { data: unknown; version: number } {
  const body = asObject(raw, ["data", "version"]);
  return { data: body.data, version: parseVersion(body.version) };
}

export function parseVersionBody(raw: unknown): { version: number } {
  const body = asObject(raw, ["version"]);
  return { version: parseVersion(body.version) };
}

// --- queries ----------------------------------------------------------------------

interface ParamDb {
  code: string;
  label: string;
  unit: string;
  normal_min: number | null;
  normal_max: number | null;
  value_min: number;
  value_max: number;
  readings_per_day: number;
  schedule_dow: number[] | null;
  version: number;
}

const toParam = (r: ParamDb): EnvParam => ({
  code: r.code,
  label: r.label,
  unit: r.unit,
  normalMin: r.normal_min,
  normalMax: r.normal_max,
  valueMin: r.value_min,
  valueMax: r.value_max,
  readingsPerDay: r.readings_per_day === 1 ? 1 : 2,
  scheduleDow: r.schedule_dow,
  version: r.version,
});

const PARAM_COLUMNS = `code, label, unit, normal_min, normal_max, value_min, value_max,
       readings_per_day, schedule_dow::int[] AS schedule_dow, version`;

/** Active parameters of a section, in display order. */
export async function loadEnvParams(section: EnvSection, tx?: Queryable): Promise<EnvParam[]> {
  const sql = `SELECT ${PARAM_COLUMNS} FROM env_param WHERE section = $1 AND active ORDER BY sort_order, code`;
  const rows = tx ? await tx.query<ParamDb>(sql, [section]) : await erpQuery<ParamDb>(sql, [section]);
  return rows.map(toParam);
}

interface RecordDb {
  id: number;
  section: EnvSection;
  form: EnvFormKey;
  day: string;
  data: unknown;
  version: number;
  updated_at: string;
  verified_at: string | null;
}

interface RecordNamesDb extends RecordDb {
  created_by_name: string;
  entered_by: string;
  entered_by_name: string;
  verified_by_name: string | null;
}

const RECORD_COLUMNS = `id, section, form, day, data, version, updated_at, verified_at`;
const NAME_COLUMNS = `created_by_name, entered_by, entered_by_name, verified_by_name`;

const toRecord = (r: RecordDb): EnvRecord =>
  ({
    id: r.id,
    section: r.section,
    form: r.form,
    day: r.day,
    data: r.data,
    version: r.version,
    updatedAt: r.updated_at,
    verified: r.verified_at !== null,
  }) as EnvRecord;

const toRecordWithNames = (r: RecordNamesDb, actorSub: string | null): EnvRecordWithNames => ({
  ...toRecord(r),
  createdByName: r.created_by_name,
  enteredByName: r.entered_by_name,
  verifiedByName: r.verified_by_name,
  verifiedAt: r.verified_at,
  mine: actorSub !== null && r.entered_by === actorSub,
});

/** Live records of a section between two days (inclusive), WITHOUT staff names (public). */
export async function listEnvRecords(section: EnvSection, start: string, end: string): Promise<EnvRecord[]> {
  const rows = await erpQuery<RecordDb>(
    `SELECT ${RECORD_COLUMNS} FROM env_daily_record
      WHERE section = $1 AND day BETWEEN $2::date AND $3::date AND deleted_at IS NULL
      ORDER BY day, form`,
    [section, start, end],
  );
  return rows.map(toRecord);
}

/** Same with staff names (approved login only; the caller checks the session). */
export async function listEnvRecordsWithNames(
  section: EnvSection,
  start: string,
  end: string,
  actorSub: string | null,
): Promise<EnvRecordWithNames[]> {
  const rows = await erpQuery<RecordNamesDb>(
    `SELECT ${RECORD_COLUMNS}, ${NAME_COLUMNS} FROM env_daily_record
      WHERE section = $1 AND day BETWEEN $2::date AND $3::date AND deleted_at IS NULL
      ORDER BY day, form`,
    [section, start, end],
  );
  return rows.map((r) => toRecordWithNames(r, actorSub));
}

/** Last reading of each meter before `day` (usage of the first day of a period). */
export async function priorMeterReadings(section: EnvSection, day: string): Promise<PriorMeterReadings> {
  const out = {} as PriorMeterReadings;
  for (const m of METERS) {
    const [row] = await erpQuery<{ day: string; reading: number }>(
      `SELECT day, (data->'readings'->>$3::text)::numeric AS reading
         FROM env_daily_record
        WHERE section = $1 AND form = 'meter' AND day < $2::date AND deleted_at IS NULL
          AND jsonb_typeof(data->'readings'->$3::text) = 'number'
        ORDER BY day DESC
        LIMIT 1`,
      [section, day, m.key],
    );
    out[m.key] = row ? { day: row.day, reading: row.reading } : null;
  }
  return out;
}

// --- audit ------------------------------------------------------------------------

/** Changed top-level fields of the form values (no values themselves for free text). */
function changedKeys(a: unknown, b: unknown): string[] {
  const x = (a ?? {}) as Record<string, unknown>;
  const y = (b ?? {}) as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter(
    (k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]),
  );
}

const auditRecord = (r: RecordDb) => ({ section: r.section, form: r.form, day: r.day, version: r.version });

// --- mutations --------------------------------------------------------------------

const DUPLICATE = "มีผู้บันทึกแบบฟอร์มนี้ของวันนี้แล้ว กรุณาโหลดหน้าใหม่แล้วแก้ไขรายการเดิม";

function mapDuplicate(err: unknown): never {
  if (err instanceof ErpDbError && err.code === "23505" && err.constraint === "env_daily_record_live_uniq") {
    throw new ErpError(409, DUPLICATE, "duplicate");
  }
  throw err;
}

async function findByKey(key: string): Promise<(RecordNamesDb & { created_by: string }) | null> {
  const [row] = await erpQuery<RecordNamesDb & { created_by: string }>(
    `SELECT ${RECORD_COLUMNS}, ${NAME_COLUMNS}, created_by FROM env_daily_record WHERE idempotency_key = $1::uuid`,
    [key],
  );
  return row ?? null;
}

function replay(a: ErpActor, row: RecordNamesDb & { created_by: string }): EnvRecordWithNames {
  if (row.created_by !== a.sub) throw new ErpError(409, "idempotencyKey นี้ถูกใช้แล้ว กรุณาโหลดหน้าใหม่");
  return toRecordWithNames(row, a.sub);
}

const actorName = (a: ErpActor) => a.name.slice(0, 200);

/** Idempotent create of one form of one day (same idempotencyKey = the first row). */
export async function createEnvRecord(a: ErpActor, input: CreateInput): Promise<EnvRecordWithNames> {
  await requireEdit(a, input.section);
  const existing = await findByKey(input.idempotencyKey);
  if (existing) return replay(a, existing);
  try {
    return await withErpTransaction(async (tx) => {
      const [row] = await tx.query<RecordNamesDb>(
        `INSERT INTO env_daily_record
           (section, form, day, data, idempotency_key, created_by, created_by_name, entered_by, entered_by_name)
         VALUES ($1, $2, $3::date, $4::jsonb, $5::uuid, $6, $7, $6, $7)
         RETURNING ${RECORD_COLUMNS}, ${NAME_COLUMNS}`,
        [input.section, input.form, input.day, JSON.stringify(input.data), input.idempotencyKey, a.sub, actorName(a)],
      );
      await erpAudit(tx, a, "env_record_create", "env_daily_record", row.id, { new: auditRecord(row) });
      return toRecordWithNames(row, a.sub);
    });
  } catch (err) {
    if (err instanceof ErpDbError && err.code === "23505" && err.constraint === "env_daily_record_idempotency_key_key") {
      const row = await findByKey(input.idempotencyKey);
      if (row) return replay(a, row);
    }
    mapDuplicate(err);
  }
}

async function lockRecord(tx: Queryable, id: number): Promise<RecordNamesDb> {
  const [row] = await tx.query<RecordNamesDb>(
    `SELECT ${RECORD_COLUMNS}, ${NAME_COLUMNS} FROM env_daily_record
      WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
    [id],
  );
  if (!row || !isEnvSection(row.section)) throw new ErpError(404, "ไม่พบรายการ");
  return row;
}

function checkVersion(row: RecordDb, version: number): void {
  if (row.version !== version) throw new ErpError(409, "รายการถูกแก้ไขโดยผู้อื่นแล้ว กรุณาโหลดหน้าใหม่", "stale");
}

export async function updateEnvRecord(
  a: ErpActor,
  id: number,
  input: { data: unknown; version: number },
): Promise<EnvRecordWithNames> {
  requireSomeEdit(a);
  return withErpTransaction(async (tx) => {
    const old = await lockRecord(tx, id);
    // permission of the record's section, before revealing its version
    await requireEdit(a, old.section, tx);
    checkVersion(old, input.version);
    const params = old.form === "quality" ? await loadEnvParams(old.section, tx) : [];
    const wasteItems = isWasteForm(old.form) ? await loadWasteItems(tx) : [];
    const data = parseData(old.form, input.data, params, wasteItems, old.data);
    const [row] = await tx.query<RecordNamesDb>(
      `UPDATE env_daily_record
          SET data = $2::jsonb, entered_by = $3, entered_by_name = $4, updated_at = now(),
              verified_by = NULL, verified_by_name = NULL, verified_at = NULL, version = version + 1
        WHERE id = $1
        RETURNING ${RECORD_COLUMNS}, ${NAME_COLUMNS}`,
      [id, JSON.stringify(data), a.sub, actorName(a)],
    );
    await erpAudit(tx, a, "env_record_update", "env_daily_record", id, {
      changed: changedKeys(old.data, row.data),
      wasVerified: old.verified_at !== null,
      old: auditRecord(old),
      new: auditRecord(row),
    });
    return toRecordWithNames(row, a.sub);
  });
}

/** Soft delete (deleted_at / deleted_by); the row stays for history. */
export async function deleteEnvRecord(a: ErpActor, id: number, version: number): Promise<void> {
  requireSomeEdit(a);
  await withErpTransaction(async (tx) => {
    const old = await lockRecord(tx, id);
    await requireEdit(a, old.section, tx);
    checkVersion(old, version);
    await tx.query(
      `UPDATE env_daily_record
          SET deleted_at = now(), deleted_by = $2, updated_at = now(), version = version + 1
        WHERE id = $1`,
      [id, a.sub],
    );
    await erpAudit(tx, a, "env_record_delete", "env_daily_record", id, { old: auditRecord(old) });
  });
}

/** Supervisor sign-off (ผู้ควบคุม). A later edit clears it. */
export async function verifyEnvRecord(a: ErpActor, id: number, version: number): Promise<EnvRecordWithNames> {
  requireSomeEdit(a);
  return withErpTransaction(async (tx) => {
    const old = await lockRecord(tx, id);
    if (!(await envAccess(a, old.section, tx)).verify) throw new ErpError(403, NO_VERIFY, "no_permission");
    checkVersion(old, version);
    if (old.entered_by === a.sub) {
      throw new ErpError(403, "ยืนยันรายการที่ตนเองบันทึกไม่ได้ ให้ผู้ควบคุมคนอื่นยืนยัน", "self_verify");
    }
    if (old.verified_at !== null) throw new ErpError(409, "รายการนี้ยืนยันแล้ว", "already_verified");
    const [row] = await tx.query<RecordNamesDb>(
      `UPDATE env_daily_record
          SET verified_by = $2, verified_by_name = $3, verified_at = now(), version = version + 1
        WHERE id = $1
        RETURNING ${RECORD_COLUMNS}, ${NAME_COLUMNS}`,
      [id, a.sub, actorName(a)],
    );
    await erpAudit(tx, a, "env_record_verify", "env_daily_record", id, { new: auditRecord(row) });
    return toRecordWithNames(row, a.sub);
  });
}

// --- parameter ranges (ERP admin) -------------------------------------------------

export interface ParamUpdateInput {
  normalMin: number | null;
  normalMax: number | null;
  version: number;
}

export function parseParamCode(value: string): string {
  if (!/^[a-z][a-z0-9_]{1,30}$/.test(value)) throw new ErpError(404, "ไม่พบพารามิเตอร์");
  return value;
}

export function parseParamBody(raw: unknown): ParamUpdateInput {
  const body = asObject(raw, ["normalMin", "normalMax", "version"]);
  const bound = (v: unknown, label: string) =>
    v === null || v === undefined ? null : decimal(v, label, { scale: 3, min: 0, max: 9_999_999 }).value;
  const normalMin = bound(body.normalMin, "ค่าต่ำสุดของช่วงปกติ");
  const normalMax = bound(body.normalMax, "ค่าสูงสุดของช่วงปกติ");
  if (normalMin !== null && normalMax !== null && normalMin > normalMax) bad("ค่าต่ำสุดต้องไม่มากกว่าค่าสูงสุด");
  return { normalMin, normalMax, version: parseVersion(body.version) };
}

export async function updateEnvParam(a: ErpActor, code: string, input: ParamUpdateInput): Promise<EnvParam> {
  if (!isErpAdmin(a)) throw new ErpError(403, "เฉพาะผู้ดูแล ERP แก้ไขช่วงค่าปกติได้", "no_permission");
  return withErpTransaction(async (tx) => {
    const [old] = await tx.query<ParamDb>(
      `SELECT ${PARAM_COLUMNS} FROM env_param WHERE code = $1 AND active FOR UPDATE`,
      [code],
    );
    if (!old) throw new ErpError(404, "ไม่พบพารามิเตอร์");
    if (old.version !== input.version) throw new ErpError(409, "ช่วงค่าถูกแก้ไขโดยผู้อื่นแล้ว กรุณาโหลดหน้าใหม่", "stale");
    const [row] = await tx.query<ParamDb>(
      `UPDATE env_param
          SET normal_min = $2::numeric, normal_max = $3::numeric, updated_at = now(), updated_by = $4,
              version = version + 1
        WHERE code = $1
        RETURNING ${PARAM_COLUMNS}`,
      [code, input.normalMin, input.normalMax, a.sub],
    );
    await erpAudit(tx, a, "env_param_update", "env_param", code, {
      old: { normalMin: old.normal_min, normalMax: old.normal_max, version: old.version },
      new: { normalMin: row.normal_min, normalMax: row.normal_max, version: row.version },
    });
    return toParam(row);
  });
}
