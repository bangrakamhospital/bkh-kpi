import "server-only";

import { erpAudit } from "@/lib/erp/audit";
import { ErpDbError, erpQuery, withErpTransaction, type Queryable } from "@/lib/erp/db";
import { ErpError, isErpAdmin, type ErpActor } from "@/lib/erp/gate";
import { parseIdempotencyKey } from "@/lib/erp/idempotency";
import { asObject, bad, bool, decimal, isoDate, text } from "@/lib/erp/validate";
import { todayIsoDate } from "@/lib/kpi/fiscal-year";
import { envAccess } from "./env";
import { ITEM_COLUMNS, toItem, type WasteItemDb } from "./env-waste-items";
import {
  ENV_WASTE_LIMITS,
  SITE_TYPES,
  WASTE_ITEM_KINDS,
  WASTE_UNITS,
  type SiteType,
  type WasteDisposal,
  type WasteDisposalPublic,
  type WasteItem,
  type WasteItemKind,
  type WasteUnit,
} from "./env-waste-types";

/**
 * Waste section of /dept/env (phase 2): disposal register
 * (erp.env_waste_disposal) and the admin-edited item lists
 * (erp.env_waste_item), migration 008. The daily waste forms go through
 * the generic record API (src/lib/dept/env.ts, section "waste").
 *
 * Permissions (server-side, every call):
 *  - disposal kg per day: public (dashboard aggregates)
 *  - disposal rows with slip numbers, contractor, baht, staff names: any
 *    approved login (the caller checks the session / erpGate)
 *  - create / edit / delete a disposal: web-app admin, erp_admin, or ERP
 *    recorder / unit_head of ENV_WASTE (envAccess(actor, "waste"))
 *  - verify (ผู้ควบคุม): admin or unit_head of ENV_WASTE, never the last editor
 *  - item lists: web-app admin / erp_admin
 * Every change writes erp.audit_log in the same transaction; detail holds
 * day / version / changed field names (no baht, no free text).
 */

const SECTION = "waste" as const;

function parseVersion(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) bad("version ไม่ถูกต้อง");
  return value;
}

function parseDay(value: unknown, today = todayIsoDate()): string {
  const day = isoDate(value, "วันที่");
  if (day === null) bad("กรุณาระบุวันที่");
  if (day < "2015-01-01") bad("วันที่อยู่นอกช่วงที่รองรับ");
  if (day > today) bad("บันทึกล่วงหน้าไม่ได้ (วันที่ต้องไม่เกินวันนี้)");
  return day;
}

const actorName = (a: ErpActor) => a.name.slice(0, 200);

function changedFields<T extends object>(a: T, b: T): string[] {
  return (Object.keys(a) as (keyof T)[])
    .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .map(String);
}

// --- disposal register: reads -----------------------------------------------------

interface DisposalDb {
  id: number;
  day: string;
  book_no: string;
  doc_no: string;
  contractor_id: number | null;
  contractor: string;
  weight_kg: number;
  amount: number | null;
  note: string;
  version: number;
  updated_at: string;
  created_by_name: string;
  entered_by: string;
  entered_by_name: string;
  verified_by_name: string | null;
  verified_at: string | null;
}

const DISPOSAL_COLUMNS = `id, day, book_no, doc_no, contractor_id, contractor, weight_kg, amount, note, version,
       updated_at, created_by_name, entered_by, entered_by_name, verified_by_name, verified_at`;

const toDisposal = (r: DisposalDb, actorSub: string | null): WasteDisposal => ({
  id: r.id,
  day: r.day,
  weightKg: r.weight_kg,
  bookNo: r.book_no,
  docNo: r.doc_no,
  contractorId: r.contractor_id,
  contractor: r.contractor,
  amount: r.amount,
  note: r.note,
  version: r.version,
  updatedAt: r.updated_at,
  createdByName: r.created_by_name,
  enteredByName: r.entered_by_name,
  verifiedByName: r.verified_by_name,
  verifiedAt: r.verified_at,
  mine: actorSub !== null && r.entered_by === actorSub,
});

/** Day + kg of the live disposals between two days (public: no slip, contractor, baht or names). */
export async function listWasteDisposalsPublic(start: string, end: string): Promise<WasteDisposalPublic[]> {
  const rows = await erpQuery<{ day: string; weight_kg: number }>(
    `SELECT day, weight_kg FROM env_waste_disposal
      WHERE day BETWEEN $1::date AND $2::date AND deleted_at IS NULL
      ORDER BY day, id`,
    [start, end],
  );
  return rows.map((r) => ({ day: r.day, weightKg: r.weight_kg }));
}

/** Full rows (approved login only; the caller checks the session). */
export async function listWasteDisposals(start: string, end: string, actorSub: string | null): Promise<WasteDisposal[]> {
  const rows = await erpQuery<DisposalDb>(
    `SELECT ${DISPOSAL_COLUMNS} FROM env_waste_disposal
      WHERE day BETWEEN $1::date AND $2::date AND deleted_at IS NULL
      ORDER BY day, book_no, doc_no, id`,
    [start, end],
  );
  return rows.map((r) => toDisposal(r, actorSub));
}

// --- disposal register: parse -----------------------------------------------------

export interface DisposalInput {
  day: string;
  bookNo: string;
  docNo: string;
  contractorId: number | null;
  weightKg: number;
  amount: number | null;
  note: string;
}

const DISPOSAL_FIELDS = ["day", "bookNo", "docNo", "contractorId", "weightKg", "amount", "note"] as const;

function parseDisposalFields(body: Record<string, unknown>): DisposalInput {
  const docNo = text(body.docNo, "เลขที่ใบส่งของ", { max: ENV_WASTE_LIMITS.docNo, required: true });
  const contractorId = body.contractorId ?? null;
  if (contractorId !== null && (typeof contractorId !== "number" || !Number.isSafeInteger(contractorId) || contractorId <= 0)) {
    bad("ผู้รับกำจัดไม่ถูกต้อง");
  }
  if (body.weightKg === null || body.weightKg === undefined) bad("กรุณากรอกน้ำหนักขยะติดเชื้อ (กก.)");
  return {
    day: parseDay(body.day),
    bookNo: text(body.bookNo, "เล่มที่", { max: ENV_WASTE_LIMITS.bookNo }),
    docNo,
    contractorId: contractorId as number | null,
    weightKg: decimal(body.weightKg, "น้ำหนัก (กก.)", { scale: 3, min: 0, max: ENV_WASTE_LIMITS.maxWeightKg, minExclusive: true }).value,
    amount:
      body.amount === null || body.amount === undefined
        ? null
        : decimal(body.amount, "จำนวนเงิน (บาท)", { scale: 2, min: 0, max: ENV_WASTE_LIMITS.maxAmount }).value,
    note: text(body.note, "หมายเหตุ", { max: ENV_WASTE_LIMITS.note, multiline: true }),
  };
}

export function parseDisposalCreateBody(raw: unknown): DisposalInput & { idempotencyKey: string } {
  const body = asObject(raw, [...DISPOSAL_FIELDS, "idempotencyKey"]);
  return { ...parseDisposalFields(body), idempotencyKey: parseIdempotencyKey(body.idempotencyKey) };
}

export function parseDisposalUpdateBody(raw: unknown): DisposalInput & { version: number } {
  const body = asObject(raw, [...DISPOSAL_FIELDS, "version"]);
  return { ...parseDisposalFields(body), version: parseVersion(body.version) };
}

export function parseVersionOnly(raw: unknown): { version: number } {
  const body = asObject(raw, ["version"]);
  return { version: parseVersion(body.version) };
}

/** Contractor name snapshot: an active contractor item, or the one already on the row. */
async function contractorName(tx: Queryable, id: number | null, keepId?: number | null): Promise<string> {
  if (id === null) return "";
  const [row] = await tx.query<{ label: string; active: boolean }>(
    `SELECT label, active FROM env_waste_item WHERE id = $1 AND kind = 'contractor'`,
    [id],
  );
  if (!row || (!row.active && id !== keepId)) bad("ผู้รับกำจัดไม่ถูกต้องหรือปิดใช้งานแล้ว");
  return row.label;
}

// --- disposal register: mutations -------------------------------------------------

const NO_EDIT = "ไม่มีสิทธิ์บันทึกทะเบียนส่งขยะติดเชื้อไปกำจัด (ต้องเป็นเจ้าหน้าที่รักษาความสะอาดที่ได้รับสิทธิ์ หรือผู้ดูแล ERP)";
const NO_VERIFY = "ไม่มีสิทธิ์ยืนยันในฐานะผู้ควบคุม (ต้องเป็นหัวหน้าหน่วยงานของกลุ่มนี้ หรือผู้ดูแล ERP)";
const DUPLICATE = "ใบส่งของเล่มที่/เลขที่นี้บันทึกแล้ว กรุณาตรวจสอบหรือแก้ไขรายการเดิม";

async function requireEdit(a: ErpActor, tx?: Queryable): Promise<void> {
  if (!(await envAccess(a, SECTION, tx)).edit) throw new ErpError(403, NO_EDIT, "no_permission");
}

function requireSomeEdit(a: ErpActor): void {
  if (!isErpAdmin(a) && !a.roles.some((r) => r.role === "recorder" || r.role === "unit_head")) {
    throw new ErpError(403, NO_EDIT, "no_permission");
  }
}

function mapDuplicate(err: unknown): never {
  if (err instanceof ErpDbError && err.code === "23505" && err.constraint === "env_waste_disposal_slip_uniq") {
    throw new ErpError(409, DUPLICATE, "duplicate");
  }
  throw err;
}

const auditDisposal = (r: DisposalDb) => ({ day: r.day, version: r.version });

async function findDisposalByKey(key: string): Promise<(DisposalDb & { created_by: string }) | null> {
  const [row] = await erpQuery<DisposalDb & { created_by: string }>(
    `SELECT ${DISPOSAL_COLUMNS}, created_by FROM env_waste_disposal WHERE idempotency_key = $1::uuid`,
    [key],
  );
  return row ?? null;
}

function replay(a: ErpActor, row: DisposalDb & { created_by: string }): WasteDisposal {
  if (row.created_by !== a.sub) throw new ErpError(409, "idempotencyKey นี้ถูกใช้แล้ว กรุณาโหลดหน้าใหม่");
  return toDisposal(row, a.sub);
}

/** Idempotent create of one delivery slip (same idempotencyKey = the first row). */
export async function createWasteDisposal(
  a: ErpActor,
  input: DisposalInput & { idempotencyKey: string },
): Promise<WasteDisposal> {
  await requireEdit(a);
  const existing = await findDisposalByKey(input.idempotencyKey);
  if (existing) return replay(a, existing);
  try {
    return await withErpTransaction(async (tx) => {
      const contractor = await contractorName(tx, input.contractorId);
      const [row] = await tx.query<DisposalDb>(
        `INSERT INTO env_waste_disposal
           (day, book_no, doc_no, contractor_id, contractor, weight_kg, amount, note, idempotency_key,
            created_by, created_by_name, entered_by, entered_by_name)
         VALUES ($1::date, $2, $3, $4, $5, $6::numeric, $7::numeric, $8, $9::uuid, $10, $11, $10, $11)
         RETURNING ${DISPOSAL_COLUMNS}`,
        [
          input.day,
          input.bookNo,
          input.docNo,
          input.contractorId,
          contractor,
          input.weightKg,
          input.amount,
          input.note,
          input.idempotencyKey,
          a.sub,
          actorName(a),
        ],
      );
      await erpAudit(tx, a, "env_disposal_create", "env_waste_disposal", row.id, { new: auditDisposal(row) });
      return toDisposal(row, a.sub);
    });
  } catch (err) {
    if (err instanceof ErpDbError && err.code === "23505" && err.constraint === "env_waste_disposal_idempotency_key_key") {
      const row = await findDisposalByKey(input.idempotencyKey);
      if (row) return replay(a, row);
    }
    mapDuplicate(err);
  }
}

async function lockDisposal(tx: Queryable, id: number): Promise<DisposalDb> {
  const [row] = await tx.query<DisposalDb>(
    `SELECT ${DISPOSAL_COLUMNS} FROM env_waste_disposal WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
    [id],
  );
  if (!row) throw new ErpError(404, "ไม่พบรายการ");
  return row;
}

function checkVersion(row: { version: number }, version: number): void {
  if (row.version !== version) throw new ErpError(409, "รายการถูกแก้ไขโดยผู้อื่นแล้ว กรุณาโหลดหน้าใหม่", "stale");
}

export async function updateWasteDisposal(
  a: ErpActor,
  id: number,
  input: DisposalInput & { version: number },
): Promise<WasteDisposal> {
  requireSomeEdit(a);
  try {
    return await withErpTransaction(async (tx) => {
      const old = await lockDisposal(tx, id);
      await requireEdit(a, tx);
      checkVersion(old, input.version);
      const contractor =
        input.contractorId === old.contractor_id && input.contractorId !== null
          ? old.contractor
          : await contractorName(tx, input.contractorId, old.contractor_id);
      const [row] = await tx.query<DisposalDb>(
        `UPDATE env_waste_disposal
            SET day = $2::date, book_no = $3, doc_no = $4, contractor_id = $5, contractor = $6,
                weight_kg = $7::numeric, amount = $8::numeric, note = $9,
                entered_by = $10, entered_by_name = $11, updated_at = now(),
                verified_by = NULL, verified_by_name = NULL, verified_at = NULL, version = version + 1
          WHERE id = $1
          RETURNING ${DISPOSAL_COLUMNS}`,
        [
          id,
          input.day,
          input.bookNo,
          input.docNo,
          input.contractorId,
          contractor,
          input.weightKg,
          input.amount,
          input.note,
          a.sub,
          actorName(a),
        ],
      );
      const pick = (r: DisposalDb) => ({
        day: r.day,
        bookNo: r.book_no,
        docNo: r.doc_no,
        contractorId: r.contractor_id,
        weightKg: r.weight_kg,
        amount: r.amount,
        note: r.note,
      });
      await erpAudit(tx, a, "env_disposal_update", "env_waste_disposal", id, {
        changed: changedFields(pick(old), pick(row)),
        wasVerified: old.verified_at !== null,
        old: auditDisposal(old),
        new: auditDisposal(row),
      });
      return toDisposal(row, a.sub);
    });
  } catch (err) {
    mapDuplicate(err);
  }
}

/** Soft delete; the row stays for history. */
export async function deleteWasteDisposal(a: ErpActor, id: number, version: number): Promise<void> {
  requireSomeEdit(a);
  await withErpTransaction(async (tx) => {
    const old = await lockDisposal(tx, id);
    await requireEdit(a, tx);
    checkVersion(old, version);
    await tx.query(
      `UPDATE env_waste_disposal
          SET deleted_at = now(), deleted_by = $2, updated_at = now(), version = version + 1
        WHERE id = $1`,
      [id, a.sub],
    );
    await erpAudit(tx, a, "env_disposal_delete", "env_waste_disposal", id, { old: auditDisposal(old) });
  });
}

/** Supervisor sign-off (ผู้ควบคุม). A later edit clears it. */
export async function verifyWasteDisposal(a: ErpActor, id: number, version: number): Promise<WasteDisposal> {
  requireSomeEdit(a);
  return withErpTransaction(async (tx) => {
    const old = await lockDisposal(tx, id);
    if (!(await envAccess(a, SECTION, tx)).verify) throw new ErpError(403, NO_VERIFY, "no_permission");
    checkVersion(old, version);
    if (old.entered_by === a.sub) {
      throw new ErpError(403, "ยืนยันรายการที่ตนเองบันทึกไม่ได้ ให้ผู้ควบคุมคนอื่นยืนยัน", "self_verify");
    }
    if (old.verified_at !== null) throw new ErpError(409, "รายการนี้ยืนยันแล้ว", "already_verified");
    const [row] = await tx.query<DisposalDb>(
      `UPDATE env_waste_disposal
          SET verified_by = $2, verified_by_name = $3, verified_at = now(), version = version + 1
        WHERE id = $1
        RETURNING ${DISPOSAL_COLUMNS}`,
      [id, a.sub, actorName(a)],
    );
    await erpAudit(tx, a, "env_disposal_verify", "env_waste_disposal", id, { new: auditDisposal(row) });
    return toDisposal(row, a.sub);
  });
}

// --- item lists (ERP admin) -------------------------------------------------------

export interface ItemCreateInput {
  kind: WasteItemKind;
  label: string;
  unit: WasteUnit;
  split: boolean;
  siteType: SiteType | null;
  valueMax: number;
  sortOrder: number;
}

export interface ItemUpdateInput {
  label: string;
  siteType: SiteType | null;
  valueMax: number;
  sortOrder: number;
  active: boolean;
  version: number;
}

const CODE_PREFIX: Record<WasteItemKind, string> = { unit: "u", hazard: "h", site: "s", contractor: "c" };

function parseLabel(v: unknown): string {
  return text(v, "ชื่อรายการ", { max: ENV_WASTE_LIMITS.itemLabel, required: true });
}

function parseValueMax(v: unknown): number {
  if (v === undefined || v === null) return 10_000;
  return decimal(v, "ค่าสูงสุดที่กรอกได้", { scale: 3, min: 0, max: ENV_WASTE_LIMITS.maxValueMax, minExclusive: true }).value;
}

function parseSortOrder(v: unknown): number {
  if (v === undefined || v === null) return 0;
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0 || v > 9999) bad("ลำดับต้องเป็นจำนวนเต็ม 0–9999");
  return v;
}

function parseSiteType(kind: WasteItemKind, v: unknown): SiteType | null {
  if (kind !== "site") {
    if (v !== undefined && v !== null) bad("ประเภทหน่วยบริการใช้ได้กับหน่วยบริการภายนอกเท่านั้น");
    return null;
  }
  if (typeof v !== "string" || !(SITE_TYPES as readonly string[]).includes(v)) bad("กรุณาเลือกประเภทหน่วยบริการ");
  return v as SiteType;
}

export function parseItemCreateBody(raw: unknown): ItemCreateInput {
  const body = asObject(raw, ["kind", "label", "unit", "split", "siteType", "valueMax", "sortOrder"]);
  if (typeof body.kind !== "string" || !(WASTE_ITEM_KINDS as readonly string[]).includes(body.kind)) bad("ชนิดรายการไม่ถูกต้อง");
  const kind = body.kind as WasteItemKind;
  let unit: WasteUnit = "kg";
  if (body.unit !== undefined && body.unit !== null) {
    if (typeof body.unit !== "string" || !(WASTE_UNITS as readonly string[]).includes(body.unit)) bad("หน่วยไม่ถูกต้อง");
    unit = body.unit as WasteUnit;
  }
  if (unit !== "kg" && kind !== "hazard") bad("หน่วยชิ้น/หลอดใช้ได้กับขยะอันตรายเท่านั้น");
  const split = body.split === undefined ? false : bool(body.split, "ชั่งแยกเนื้อ/เข็ม/แก้ว");
  if (split && kind !== "unit") bad("ชั่งแยกเนื้อ/เข็ม/แก้วใช้ได้กับหน่วยงานเท่านั้น");
  return {
    kind,
    label: parseLabel(body.label),
    unit,
    split,
    siteType: parseSiteType(kind, body.siteType),
    valueMax: parseValueMax(body.valueMax),
    sortOrder: parseSortOrder(body.sortOrder),
  };
}

export function parseItemUpdateBody(raw: unknown): Omit<ItemUpdateInput, "siteType"> & { siteType: unknown } {
  const body = asObject(raw, ["label", "siteType", "valueMax", "sortOrder", "active", "version"]);
  return {
    label: parseLabel(body.label),
    siteType: body.siteType,
    valueMax: parseValueMax(body.valueMax),
    sortOrder: parseSortOrder(body.sortOrder),
    active: bool(body.active, "สถานะใช้งาน"),
    version: parseVersion(body.version),
  };
}

function requireAdmin(a: ErpActor): void {
  if (!isErpAdmin(a)) throw new ErpError(403, "เฉพาะผู้ดูแล ERP แก้ไขรายการได้", "no_permission");
}

function mapItemDuplicate(err: unknown): never {
  if (err instanceof ErpDbError && err.code === "23505" && err.constraint === "env_waste_item_label_uniq") {
    throw new ErpError(409, "มีรายการชื่อนี้ในหมวดเดียวกันแล้ว", "duplicate");
  }
  throw err;
}

async function checkActiveLimit(tx: Queryable, kind: WasteItemKind): Promise<void> {
  const [row] = await tx.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM env_waste_item WHERE kind = $1 AND active`,
    [kind],
  );
  if ((row?.n ?? 0) >= ENV_WASTE_LIMITS.maxItemsPerKind) {
    bad(`รายการที่ใช้งานในหมวดนี้ได้ไม่เกิน ${ENV_WASTE_LIMITS.maxItemsPerKind} รายการ`);
  }
}

const auditItem = (r: WasteItemDb) => ({ kind: r.kind, code: r.code, version: r.version });

export async function createWasteItem(a: ErpActor, input: ItemCreateInput): Promise<WasteItem> {
  requireAdmin(a);
  try {
    return await withErpTransaction(async (tx) => {
      // serialize creates of the same kind (active-count limit)
      await tx.query(`SELECT pg_advisory_xact_lock(hashtext('env_waste_item:' || $1))`, [input.kind]);
      await checkActiveLimit(tx, input.kind);
      // the code is derived from the id so it never changes and never collides
      const [{ id }] = await tx.query<{ id: number }>(
        `SELECT nextval(pg_get_serial_sequence('env_waste_item', 'id')) AS id`,
      );
      const [row] = await tx.query<WasteItemDb>(
        `INSERT INTO env_waste_item (id, kind, code, label, unit, split, site_type, value_max, sort_order, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::numeric, $9, $10)
         RETURNING ${ITEM_COLUMNS}`,
        [
          id,
          input.kind,
          `${CODE_PREFIX[input.kind]}${id}`,
          input.label,
          input.unit,
          input.split,
          input.siteType,
          input.valueMax,
          input.sortOrder,
          a.sub,
        ],
      );
      await erpAudit(tx, a, "env_waste_item_create", "env_waste_item", row.id, { new: auditItem(row) });
      return toItem(row);
    });
  } catch (err) {
    mapItemDuplicate(err);
  }
}

export async function updateWasteItem(
  a: ErpActor,
  id: number,
  input: ReturnType<typeof parseItemUpdateBody>,
): Promise<WasteItem> {
  requireAdmin(a);
  try {
    return await withErpTransaction(async (tx) => {
      const [old] = await tx.query<WasteItemDb>(`SELECT ${ITEM_COLUMNS} FROM env_waste_item WHERE id = $1 FOR UPDATE`, [id]);
      if (!old) throw new ErpError(404, "ไม่พบรายการ");
      if (old.version !== input.version) throw new ErpError(409, "รายการถูกแก้ไขโดยผู้อื่นแล้ว กรุณาโหลดหน้าใหม่", "stale");
      const siteType = parseSiteType(old.kind, input.siteType);
      if (input.active && !old.active) {
        await tx.query(`SELECT pg_advisory_xact_lock(hashtext('env_waste_item:' || $1))`, [old.kind]);
        await checkActiveLimit(tx, old.kind);
      }
      const [row] = await tx.query<WasteItemDb>(
        `UPDATE env_waste_item
            SET label = $2, site_type = $3, value_max = $4::numeric, sort_order = $5, active = $6,
                updated_at = now(), updated_by = $7, version = version + 1
          WHERE id = $1
          RETURNING ${ITEM_COLUMNS}`,
        [id, input.label, siteType, input.valueMax, input.sortOrder, input.active, a.sub],
      );
      const pick = (r: WasteItemDb) => ({
        label: r.label,
        siteType: r.site_type,
        valueMax: r.value_max,
        sortOrder: r.sort_order,
        active: r.active,
      });
      await erpAudit(tx, a, "env_waste_item_update", "env_waste_item", id, {
        changed: changedFields(pick(old), pick(row)),
        old: auditItem(old),
        new: auditItem(row),
      });
      return toItem(row);
    });
  } catch (err) {
    mapItemDuplicate(err);
  }
}
