-- 007: environment dashboard (/dept/env) — manual daily logs of the
-- hospital's water supply / wastewater system (phase 1, section "water")
-- and later the waste logs (phase 2, section "waste"). None of this is in
-- HOSxP: staff type it from the paper forms. PostgreSQL 14+. Runs in one
-- transaction with search_path = erp. Additive only (two new tables).
--
-- env_param        water-quality parameters + normal ranges (config, editable
--                  by an ERP admin in the app; seeded with the form's ranges)
-- env_daily_record one row = one paper form of one section on one day
--                  (section "water": forms quality / wastewater / meter / pump).
--                  The form values are a JSON object validated strictly by the
--                  app (src/lib/dept/env.ts); unknown keys are refused there.
--
-- Same rules as erp.dept_expense (006): idempotent create (UUID per form
-- submission), optimistic concurrency (version), soft delete (deleted_at),
-- every change written to erp.audit_log in the same transaction. Staff
-- identity (sub + display name) is stored on the row; the app shows names
-- only to logged-in users.

CREATE TABLE env_param (
  code             text PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]{1,30}$'),
  section          text NOT NULL CHECK (section ~ '^[a-z][a-z0-9-]{1,20}$'),
  label            text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 120),
  unit             text NOT NULL DEFAULT '' CHECK (length(unit) <= 20),
  -- normal range shown as a band; NULL = no bound on that side
  normal_min       numeric(10, 3),
  normal_max       numeric(10, 3),
  -- sanity limits of an entered value (input validation, not the normal range)
  value_min        numeric(10, 3) NOT NULL DEFAULT 0,
  value_max        numeric(10, 3) NOT NULL,
  -- 1 or 2 readings per day (slot 1 = 11:00, slot 2 = 14:00)
  readings_per_day smallint NOT NULL CHECK (readings_per_day IN (1, 2)),
  -- expected ISO weekdays (1 = Monday .. 7 = Sunday); NULL = every day.
  -- Informational only: a reading on another day is still accepted.
  schedule_dow     smallint[] CHECK (schedule_dow IS NULL OR schedule_dow <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  sort_order       smallint NOT NULL DEFAULT 0,
  active           boolean NOT NULL DEFAULT true,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       text,
  version          integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  CONSTRAINT env_param_normal_ck CHECK (normal_min IS NULL OR normal_max IS NULL OR normal_min <= normal_max),
  CONSTRAINT env_param_value_ck CHECK (value_min < value_max)
);

-- Ranges of the hospital's water-quality form (public standard values).
INSERT INTO env_param
  (code, section, label, unit, normal_min, normal_max, value_min, value_max, readings_per_day, schedule_dow, sort_order)
VALUES
  ('cl_tap',        'water', 'คลอรีนตกค้างน้ำประปา (ระบบประปา)',        'mg/L', 0.1, 0.2, 0, 20,   2, NULL,        10),
  ('cl_effluent',   'water', 'คลอรีนตกค้างน้ำทิ้ง ระบบบำบัดน้ำเสีย',     'mg/L', 0.2, 0.5, 0, 20,   2, NULL,        20),
  ('cl_aeration',   'water', 'คลอรีนตกค้างน้ำทิ้ง บ่อเติมอากาศ',        'mg/L', 0,   0.1, 0, 20,   2, NULL,        30),
  ('ph_aeration',   'water', 'pH บ่อเติมอากาศ',                         '',     6.5, 8.5, 0, 14,   2, NULL,        40),
  ('ph_chlorine',   'water', 'pH บ่อเติมคลอรีน',                        '',     6.5, 8.5, 0, 14,   2, NULL,        50),
  ('sv30_aeration', 'water', 'SV30 บ่อเติมอากาศ',                       'mL',   150, 250, 0, 1000, 2, NULL,        60),
  ('do_aeration',   'water', 'DO บ่อเติมอากาศ',                         'mg/L', 2,   3,   0, 20,   1, '{1,3,5}',   70);

CREATE TABLE env_daily_record (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  section          text NOT NULL CHECK (section ~ '^[a-z][a-z0-9-]{1,20}$'),
  form             text NOT NULL CHECK (form ~ '^[a-z][a-z0-9_]{1,30}$'),
  day              date NOT NULL,
  data             jsonb NOT NULL,
  -- one UUID per form submission: a retry returns the first row
  idempotency_key  uuid UNIQUE,
  created_by       text NOT NULL,
  created_by_name  text NOT NULL DEFAULT '',
  created_at       timestamptz NOT NULL DEFAULT now(),
  entered_by       text NOT NULL,
  entered_by_name  text NOT NULL DEFAULT '',
  updated_at       timestamptz NOT NULL DEFAULT now(),
  -- supervisor sign-off (ผู้ควบคุม); cleared by any later edit
  verified_by      text,
  verified_by_name text,
  verified_at      timestamptz,
  -- optimistic concurrency: an edit / delete / verify must send the version it read
  version          integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  deleted_at       timestamptz,
  deleted_by       text,
  CONSTRAINT env_daily_record_day_ck CHECK (day BETWEEN DATE '2015-01-01' AND DATE '2100-12-31'),
  CONSTRAINT env_daily_record_data_ck CHECK (jsonb_typeof(data) = 'object' AND pg_column_size(data) <= 16384),
  CONSTRAINT env_daily_record_verified_ck CHECK ((verified_by IS NULL) = (verified_at IS NULL)),
  CONSTRAINT env_daily_record_deleted_ck CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

-- One live record per (section, form, day).
CREATE UNIQUE INDEX env_daily_record_live_uniq
  ON env_daily_record (section, form, day)
  WHERE deleted_at IS NULL;

-- App account: read / insert / update (soft delete is an UPDATE); never a
-- physical DELETE. env_param: read + update of the ranges only.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bkh_erp_app') THEN
    EXECUTE 'REVOKE ALL ON TABLE env_daily_record FROM bkh_erp_app';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON TABLE env_daily_record TO bkh_erp_app';
    EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE env_daily_record_id_seq TO bkh_erp_app';
    EXECUTE 'REVOKE ALL ON TABLE env_param FROM bkh_erp_app';
    EXECUTE 'GRANT SELECT, UPDATE ON TABLE env_param TO bkh_erp_app';
  END IF;
END
$$;
