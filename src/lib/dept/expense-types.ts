/**
 * Types of the manual department expenses (/dept/*, PostgreSQL
 * erp.dept_expense, migration 006). Pure module, usable by the client.
 * Person names and individual amounts are sensitive: only the detail API
 * (department-finance permission) returns them.
 */

/** One expense line (detail view only). */
export interface DeptExpenseRow {
  id: number;
  dept: string;
  /** "YYYY-MM". */
  month: string;
  item: string;
  personName: string;
  amount: number;
  note: string;
  enteredByName: string;
  /** ISO 8601. */
  updatedAt: string;
  /** Send back as `version` when editing / deleting (409 when stale). */
  version: number;
}

/** Month total (any logged-in user; no names). */
export interface DeptExpenseMonthTotal {
  /** "YYYY-MM". */
  month: string;
  baht: number;
  lines: number;
}

/** GET /api/dept/expenses?dept=&fy= */
export interface DeptExpenseListResponse {
  dept: string;
  fiscalYear: number;
  rows: DeptExpenseRow[];
  canEdit: boolean;
  /** Default item of a new line (registry). */
  defaultItem: string;
}

export const DEPT_EXPENSE_LIMITS = {
  item: 120,
  personName: 120,
  note: 500,
  maxAmount: 99_999_999.99,
} as const;
