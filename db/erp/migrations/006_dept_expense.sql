-- 006: manual monthly expenses of the department dashboards (/dept/*),
-- e.g. the ophthalmologist's monthly lump-sum wage of the eye clinic,
-- which HOSxP does not hold. PostgreSQL 14+. Runs in one transaction with
-- search_path = erp. Additive only (one new table).
--
-- One row = one expense line of one department in one month: item name
-- (default "ค่าจ้างจักษุแพทย์"), optional person name (free text typed by
-- staff, e.g. the paid physician), amount in baht, note. The dashboard
-- sums the live rows of a month into the department's expense.
--
-- Person names and individual amounts are sensitive: they live only in
-- this table (and its audit rows). The app shows them only to users with
-- the department-finance permission (src/lib/dept/expense.ts).
--
-- Rows are never physically deleted by the app: "delete" sets deleted_at
-- (soft delete) so the history stays readable; every create / update /
-- delete / copy is written to erp.audit_log in the same transaction.

CREATE TABLE dept_expense (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- department slug of the app registry (src/lib/dept/registry.ts)
  dept            text NOT NULL CHECK (dept ~ '^[a-z][a-z0-9-]{1,30}$'),
  -- first day of the month (Gregorian)
  month           date NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
  item            text NOT NULL CHECK (length(btrim(item)) BETWEEN 1 AND 120),
  person_name     text NOT NULL DEFAULT '' CHECK (length(person_name) <= 120),
  amount          numeric(14, 2) NOT NULL CHECK (amount >= 0 AND amount <= 99999999.99),
  note            text NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  -- one UUID per form submission: a retry returns the first row
  idempotency_key uuid UNIQUE,
  created_by      text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  entered_by      text NOT NULL,
  entered_by_name text NOT NULL DEFAULT '',
  updated_at      timestamptz NOT NULL DEFAULT now(),
  -- optimistic concurrency: an edit / delete must send the version it read
  version         integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  deleted_at      timestamptz,
  deleted_by      text,
  CONSTRAINT dept_expense_month_range_ck CHECK (month BETWEEN DATE '2015-01-01' AND DATE '2100-12-01'),
  CONSTRAINT dept_expense_deleted_ck CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

-- One live line per (department, month, item, person).
CREATE UNIQUE INDEX dept_expense_live_uniq
  ON dept_expense (dept, month, lower(item), lower(person_name))
  WHERE deleted_at IS NULL;

CREATE INDEX dept_expense_dept_month_idx
  ON dept_expense (dept, month)
  WHERE deleted_at IS NULL;

-- App account: read / insert / update (soft delete is an UPDATE); never a
-- physical DELETE.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bkh_erp_app') THEN
    EXECUTE 'REVOKE ALL ON TABLE dept_expense FROM bkh_erp_app';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON TABLE dept_expense TO bkh_erp_app';
    EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE dept_expense_id_seq TO bkh_erp_app';
  END IF;
END
$$;
