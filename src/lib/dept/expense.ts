import "server-only";

import { erpAudit } from "@/lib/erp/audit";
import { ErpDbError, erpQuery, withErpTransaction, type Queryable } from "@/lib/erp/db";
import { ErpError, isErpAdmin, type ErpActor } from "@/lib/erp/gate";
import { asObject, bad, decimal, text } from "@/lib/erp/validate";
import { parseIdempotencyKey } from "@/lib/erp/idempotency";
import { fiscalYearRange, todayIsoDate } from "@/lib/kpi/fiscal-year";
import { findActiveDept } from "./registry";
import {
  DEPT_EXPENSE_LIMITS,
  type DeptExpenseMonthTotal,
  type DeptExpenseRow,
} from "./expense-types";

/**
 * Manual monthly expenses of the department dashboards (erp.dept_expense,
 * migration 006), e.g. the ophthalmologist's monthly lump-sum wage.
 * Same database, gate, validation and audit as the ERP (src/lib/erp/*).
 *
 * Permissions, per department (server-side only; ERP roles re-read on
 * every request by erpGate, the unit resolved on every check):
 *  - month totals (no names): any approved login (like /clinic revenue);
 *    read by the page itself, not through this permission.
 *  - lines with person names / individual amounts (view):
 *      web-app admin, erp_admin, finance, director  -> every department
 *      unit_head of the department's org_unit       -> that department
 *  - create / edit / delete / copy (edit):
 *      web-app admin, erp_admin, finance            -> every department
 *      unit_head of the department's org_unit       -> that department
 *    (director stays view-only). The department's org_unit is the ACTIVE
 *    erp.org_unit whose code = registry `orgUnitCode` (eye: "EYE").
 * Every change writes erp.audit_log in the same transaction (entity
 * "dept_expense"; detail = changed field names, amounts, item, month,
 * version; person name / note only as present flags, see auditLine).
 */

export interface DeptAccess {
  view: boolean;
  edit: boolean;
}

const globalEdit = (a: ErpActor) => isErpAdmin(a) || a.roles.some((r) => r.role === "finance");
const globalView = (a: ErpActor) => globalEdit(a) || a.roles.some((r) => r.role === "director");

/** Is the actor the unit_head of the department's (active) org_unit? */
async function isDeptUnitHead(a: ErpActor, dept: string, tx?: Queryable): Promise<boolean> {
  const code = findActiveDept(dept)?.orgUnitCode;
  const unitIds = a.roles.flatMap((r) => (r.role === "unit_head" && r.orgUnitId !== null ? [r.orgUnitId] : []));
  if (!code || unitIds.length === 0) return false;
  const sql = `SELECT id FROM org_unit WHERE code = $1 AND active`;
  const [row] = tx
    ? await tx.query<{ id: number }>(sql, [code])
    : await erpQuery<{ id: number }>(sql, [code]);
  return row !== undefined && unitIds.includes(row.id);
}

export async function deptAccess(a: ErpActor, dept: string, tx?: Queryable): Promise<DeptAccess> {
  if (globalEdit(a)) return { view: true, edit: true };
  if (await isDeptUnitHead(a, dept, tx)) return { view: true, edit: true };
  return { view: globalView(a), edit: false };
}

const NO_VIEW =
  "ไม่มีสิทธิ์ดูรายจ่ายรายบุคคลของแผนกนี้ (ต้องเป็นหัวหน้าหน่วยงานของแผนก หรือมีบทบาทการเงิน / ผู้บริหาร / ผู้ดูแล ERP)";
const NO_EDIT =
  "ไม่มีสิทธิ์แก้ไขรายจ่ายของแผนกนี้ (ต้องเป็นหัวหน้าหน่วยงานของแผนก หรือมีบทบาทการเงิน / ผู้ดูแล ERP)";

export async function requireDeptView(a: ErpActor, dept: string): Promise<DeptAccess> {
  const access = await deptAccess(a, dept);
  if (!access.view) throw new ErpError(403, NO_VIEW, "no_permission");
  return access;
}

/** Cheap pre-check: no edit right in any department -> 403 before any lookup. */
function requireSomeEdit(a: ErpActor): void {
  if (!globalEdit(a) && !a.roles.some((r) => r.role === "unit_head")) {
    throw new ErpError(403, NO_EDIT, "no_permission");
  }
}

export async function requireDeptEdit(a: ErpActor, dept: string, tx?: Queryable): Promise<void> {
  if (!(await deptAccess(a, dept, tx)).edit) throw new ErpError(403, NO_EDIT, "no_permission");
}
// --- parsing --------------------------------------------------------------------

export function parseDept(value: unknown): string {
  if (typeof value !== "string" || !findActiveDept(value)) bad("แผนกไม่ถูกต้อง");
  return value;
}

/** "YYYY-MM" between 2015-01 and 2100-12. */
export function parseMonth(value: unknown, label = "เดือน"): string {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    bad(`${label}ไม่ถูกต้อง (รูปแบบ YYYY-MM ค.ศ.)`);
  }
  if (value < "2015-01" || value > "2100-12") bad(`${label}อยู่นอกช่วงที่รองรับ`);
  return value;
}

export function parseFiscalYearParam(value: string | null): number {
  if (!value || !/^\d{4}$/.test(value)) bad("ปีงบประมาณไม่ถูกต้อง");
  const fy = Number(value);
  if (fy < 2558 || fy > 2643) bad("ปีงบประมาณไม่ถูกต้อง");
  return fy;
}

function parseVersion(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) bad("version ไม่ถูกต้อง");
  return value;
}

interface LineFields {
  item: string;
  personName: string;
  amount: { value: number; sql: string };
  note: string;
}

function parseLineFields(body: Record<string, unknown>): LineFields {
  return {
    item: text(body.item, "รายการ", { max: DEPT_EXPENSE_LIMITS.item, required: true }),
    personName: text(body.personName, "ชื่อผู้รับเงิน", { max: DEPT_EXPENSE_LIMITS.personName }),
    amount: decimal(body.amount, "จำนวนเงิน", { scale: 2, min: 0, max: DEPT_EXPENSE_LIMITS.maxAmount }),
    note: text(body.note, "หมายเหตุ", { max: DEPT_EXPENSE_LIMITS.note, multiline: true }),
  };
}

export interface CreateInput extends LineFields {
  dept: string;
  month: string;
  idempotencyKey: string;
}

export function parseCreateBody(raw: unknown): CreateInput {
  const body = asObject(raw, ["dept", "month", "item", "personName", "amount", "note", "idempotencyKey"]);
  return {
    dept: parseDept(body.dept),
    month: parseMonth(body.month),
    idempotencyKey: parseIdempotencyKey(body.idempotencyKey),
    ...parseLineFields(body),
  };
}

export interface UpdateInput extends LineFields {
  version: number;
}

export function parseUpdateBody(raw: unknown): UpdateInput {
  const body = asObject(raw, ["item", "personName", "amount", "note", "version"]);
  return { version: parseVersion(body.version), ...parseLineFields(body) };
}

export function parseDeleteBody(raw: unknown): { version: number } {
  const body = asObject(raw, ["version"]);
  return { version: parseVersion(body.version) };
}

export interface CopyInput {
  dept: string;
  fromMonth: string;
  toMonth: string;
}

/**
 * Copy is for the monthly lump sum when a month has started: both months
 * must be the current month (Asia/Bangkok) or earlier. Never allowed into
 * a future month (advance lines are added one by one with the form).
 */
export function parseCopyBody(raw: unknown, today = todayIsoDate()): CopyInput {
  const body = asObject(raw, ["dept", "fromMonth", "toMonth"]);
  const input = {
    dept: parseDept(body.dept),
    fromMonth: parseMonth(body.fromMonth, "เดือนต้นทาง"),
    toMonth: parseMonth(body.toMonth, "เดือนปลายทาง"),
  };
  if (input.fromMonth === input.toMonth) bad("เดือนต้นทางและปลายทางต้องต่างกัน");
  const thisMonth = today.slice(0, 7);
  if (input.toMonth > thisMonth || input.fromMonth > thisMonth) {
    bad("คัดลอกได้เฉพาะเดือนปัจจุบันหรือเดือนที่ผ่านมา (รายการเดือนล่วงหน้าให้เพิ่มทีละรายการ)");
  }
  return input;
}

// --- queries ----------------------------------------------------------------------

interface LineDb {
  id: number;
  dept: string;
  month: string;
  item: string;
  person_name: string;
  amount: number;
  note: string;
  entered_by_name: string;
  updated_at: string;
  version: number;
}

const LINE_COLUMNS = `id, dept, to_char(month, 'YYYY-MM') AS month, item, person_name, amount, note,
       entered_by_name, updated_at, version`;

const toRow = (r: LineDb): DeptExpenseRow => ({
  id: r.id,
  dept: r.dept,
  month: r.month,
  item: r.item,
  personName: r.person_name,
  amount: r.amount,
  note: r.note,
  enteredByName: r.entered_by_name,
  updatedAt: r.updated_at,
  version: r.version,
});

const firstDay = (month: string) => `${month}-01`;

/** Live lines of a department in a fiscal year (detail permission). */
export async function listDeptExpenses(dept: string, fiscalYear: number): Promise<DeptExpenseRow[]> {
  const range = fiscalYearRange(fiscalYear);
  const rows = await erpQuery<LineDb>(
    `SELECT ${LINE_COLUMNS}
       FROM dept_expense
      WHERE dept = $1 AND month BETWEEN $2::date AND $3::date AND deleted_at IS NULL
      ORDER BY month, lower(item), lower(person_name), id`,
    [dept, firstDay(range.months[0]), firstDay(range.months[11])],
  );
  return rows.map(toRow);
}

/** Month totals of a department in a fiscal year (no names; any login). */
export async function deptExpenseMonthTotals(
  dept: string,
  fiscalYear: number,
): Promise<DeptExpenseMonthTotal[]> {
  const range = fiscalYearRange(fiscalYear);
  const rows = await erpQuery<{ month: string; baht: number; lines: number }>(
    `SELECT to_char(month, 'YYYY-MM') AS month, SUM(amount) AS baht, COUNT(*)::bigint AS lines
       FROM dept_expense
      WHERE dept = $1 AND month BETWEEN $2::date AND $3::date AND deleted_at IS NULL
      GROUP BY month`,
    [dept, firstDay(range.months[0]), firstDay(range.months[11])],
  );
  const byMonth = new Map(rows.map((r) => [r.month, r]));
  return range.months.map((month) => ({
    month,
    baht: byMonth.get(month)?.baht ?? 0,
    lines: byMonth.get(month)?.lines ?? 0,
  }));
}

/**
 * Audit detail of a line. Same rule as the ERP master data: no personal
 * values in audit_log, so the person name and the note (free text) are
 * recorded only as "present" flags; amounts, item, month and version are
 * recorded so every money change stays traceable (the line itself keeps
 * its values, a delete is soft).
 */
const auditLine = (r: LineDb) => ({
  dept: r.dept,
  month: r.month,
  item: r.item,
  hasPersonName: r.person_name !== "",
  amount: r.amount,
  hasNote: r.note !== "",
  version: r.version,
});

/** Field names that differ between two versions of a line. */
function changedFields(a: LineDb, b: LineDb): string[] {
  const fields: [string, unknown, unknown][] = [
    ["item", a.item, b.item],
    ["personName", a.person_name, b.person_name],
    ["amount", a.amount, b.amount],
    ["note", a.note, b.note],
  ];
  return fields.filter(([, x, y]) => x !== y).map(([name]) => name);
}

const DUPLICATE = "มีรายการนี้ (รายการ + ชื่อผู้รับเงิน) ในเดือนนี้แล้ว ให้แก้ไขรายการเดิมแทน";

function mapDuplicate(err: unknown): never {
  if (err instanceof ErpDbError && err.code === "23505" && err.constraint === "dept_expense_live_uniq") {
    throw new ErpError(409, DUPLICATE, "duplicate");
  }
  throw err;
}

async function findByKey(key: string): Promise<(LineDb & { created_by: string }) | null> {
  const [row] = await erpQuery<LineDb & { created_by: string }>(
    `SELECT ${LINE_COLUMNS}, created_by FROM dept_expense WHERE idempotency_key = $1::uuid`,
    [key],
  );
  return row ?? null;
}

function replay(a: ErpActor, row: LineDb & { created_by: string }): DeptExpenseRow {
  if (row.created_by !== a.sub) throw new ErpError(409, "idempotencyKey นี้ถูกใช้แล้ว กรุณาโหลดหน้าใหม่");
  return toRow(row);
}

/** Idempotent create (same idempotencyKey = the first row). */
export async function createDeptExpense(a: ErpActor, input: CreateInput): Promise<DeptExpenseRow> {
  await requireDeptEdit(a, input.dept);
  const existing = await findByKey(input.idempotencyKey);
  if (existing) return replay(a, existing);
  try {
    return await withErpTransaction(async (tx) => {
      const [row] = await tx.query<LineDb>(
        `INSERT INTO dept_expense
           (dept, month, item, person_name, amount, note, idempotency_key,
            created_by, entered_by, entered_by_name)
         VALUES ($1, $2::date, $3, $4, $5::numeric, $6, $7::uuid, $8, $8, $9)
         RETURNING ${LINE_COLUMNS}`,
        [
          input.dept,
          firstDay(input.month),
          input.item,
          input.personName,
          input.amount.sql,
          input.note,
          input.idempotencyKey,
          a.sub,
          a.name.slice(0, 200),
        ],
      );
      await erpAudit(tx, a, "dept_expense_create", "dept_expense", row.id, { new: auditLine(row) });
      return toRow(row);
    });
  } catch (err) {
    if (err instanceof ErpDbError && err.code === "23505" && err.constraint === "dept_expense_idempotency_key_key") {
      const row = await findByKey(input.idempotencyKey);
      if (row) return replay(a, row);
    }
    mapDuplicate(err);
  }
}

async function lockLine(a: ErpActor, tx: Queryable, id: number, version: number): Promise<LineDb> {
  const [row] = await tx.query<LineDb>(
    `SELECT ${LINE_COLUMNS} FROM dept_expense WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
    [id],
  );
  if (!row) throw new ErpError(404, "ไม่พบรายการ");
  // permission of the line's department, before revealing its version
  await requireDeptEdit(a, row.dept, tx);
  if (row.version !== version) {
    throw new ErpError(409, "รายการถูกแก้ไขโดยผู้อื่นแล้ว กรุณาโหลดหน้าใหม่", "stale");
  }
  return row;
}

export async function updateDeptExpense(
  a: ErpActor,
  id: number,
  input: UpdateInput,
): Promise<DeptExpenseRow> {
  requireSomeEdit(a);
  try {
    return await withErpTransaction(async (tx) => {
      const old = await lockLine(a, tx, id, input.version);
      const [row] = await tx.query<LineDb>(
        `UPDATE dept_expense
            SET item = $2, person_name = $3, amount = $4::numeric, note = $5,
                entered_by = $6, entered_by_name = $7, updated_at = now(), version = version + 1
          WHERE id = $1
          RETURNING ${LINE_COLUMNS}`,
        [id, input.item, input.personName, input.amount.sql, input.note, a.sub, a.name.slice(0, 200)],
      );
      await erpAudit(tx, a, "dept_expense_update", "dept_expense", id, {
        changed: changedFields(old, row),
        old: auditLine(old),
        new: auditLine(row),
      });
      return toRow(row);
    });
  } catch (err) {
    mapDuplicate(err);
  }
}

/** Soft delete (deleted_at / deleted_by); the row stays for history. */
export async function deleteDeptExpense(a: ErpActor, id: number, version: number): Promise<void> {
  requireSomeEdit(a);
  await withErpTransaction(async (tx) => {
    const old = await lockLine(a, tx, id, version);
    await tx.query(
      `UPDATE dept_expense
          SET deleted_at = now(), deleted_by = $2, updated_at = now(), version = version + 1
        WHERE id = $1`,
      [id, a.sub],
    );
    await erpAudit(tx, a, "dept_expense_delete", "dept_expense", id, { old: auditLine(old) });
  });
}

/**
 * Copy every live line of `fromMonth` into `toMonth` (the lump sum repeats
 * monthly). Refused when the target month already has lines (409), so a
 * double click cannot duplicate. Returns the new lines.
 */
export async function copyDeptExpenseMonth(a: ErpActor, input: CopyInput): Promise<DeptExpenseRow[]> {
  await requireDeptEdit(a, input.dept);
  try {
    return await withErpTransaction(async (tx) => {
      // Serialise copies of the same department (transaction-scoped lock).
      await tx.query(`SELECT pg_advisory_xact_lock(hashtext('dept_expense:' || $1))`, [input.dept]);
      const [target] = await tx.query<{ n: number }>(
        `SELECT COUNT(*)::bigint AS n FROM dept_expense
          WHERE dept = $1 AND month = $2::date AND deleted_at IS NULL`,
        [input.dept, firstDay(input.toMonth)],
      );
      if (target.n > 0) {
        throw new ErpError(409, "เดือนปลายทางมีรายการอยู่แล้ว คัดลอกได้เฉพาะเดือนที่ยังไม่มีรายการ", "target_not_empty");
      }
      const rows = await tx.query<LineDb>(
        `INSERT INTO dept_expense
           (dept, month, item, person_name, amount, note, created_by, entered_by, entered_by_name)
         SELECT dept, $3::date, item, person_name, amount, note, $4, $4, $5
           FROM dept_expense
          WHERE dept = $1 AND month = $2::date AND deleted_at IS NULL
          ORDER BY id
         RETURNING ${LINE_COLUMNS}`,
        [input.dept, firstDay(input.fromMonth), firstDay(input.toMonth), a.sub, a.name.slice(0, 200)],
      );
      if (rows.length === 0) throw new ErpError(404, "เดือนต้นทางไม่มีรายการให้คัดลอก", "source_empty");
      for (const row of rows) {
        await erpAudit(tx, a, "dept_expense_create", "dept_expense", row.id, {
          new: auditLine(row),
          copiedFrom: input.fromMonth,
        });
      }
      return rows.map(toRow);
    });
  } catch (err) {
    mapDuplicate(err);
  }
}
