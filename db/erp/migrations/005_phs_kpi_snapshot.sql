-- 005: snapshots of the Phitsanulok provincial KPI system (PHS-KPI,
-- kpi.plkhealth.go.th) for /hospital: the KPI definitions and the monthly
-- report of อ.บางระกำ, fetched by the server about once a day.
-- PostgreSQL 14+. Runs in one transaction with search_path = erp.
-- Additive only (two new tables, one new function).
--
-- `data` holds whitelisted fields only (src/lib/kpi/phs/province-schema.ts):
-- no person fields (the province's responsible-person field is never
-- stored), no patient data. A new snapshot row is written only when the
-- content changed (sha256 of the canonical JSON); every sync attempt is
-- logged in phs_kpi_sync_log so the page can show "ดึงข้อมูลล่าสุด".

CREATE TABLE phs_kpi_snapshot (
  id           bigserial PRIMARY KEY,
  fiscal_year  integer NOT NULL,
  data         jsonb NOT NULL,
  -- hex SHA-256 of the canonical JSON the app hashed (change detection)
  sha256       text NOT NULL,
  kpi_count    integer NOT NULL,
  report_count integer NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT phs_kpi_snapshot_fy_ck CHECK (fiscal_year BETWEEN 2560 AND 2700),
  CONSTRAINT phs_kpi_snapshot_data_object_ck CHECK (jsonb_typeof(data) = 'object'),
  -- ~70 KB today; 1 MB leaves room without letting a bad response bloat the table
  CONSTRAINT phs_kpi_snapshot_data_size_ck CHECK (octet_length(data::text) < 1048576),
  CONSTRAINT phs_kpi_snapshot_sha256_ck CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT phs_kpi_snapshot_counts_ck CHECK (kpi_count BETWEEN 1 AND 500 AND report_count BETWEEN 0 AND 500)
);

CREATE INDEX phs_kpi_snapshot_fy_idx ON phs_kpi_snapshot (fiscal_year, id DESC);

CREATE TABLE phs_kpi_sync_log (
  id           bigserial PRIMARY KEY,
  fiscal_year  integer NOT NULL,
  -- 'auto' = daily refresh triggered by a page view, 'admin' = manual
  triggered_by text NOT NULL CHECK (triggered_by IN ('auto', 'admin')),
  -- 'stored' = new snapshot written, 'unchanged' = same content as the
  -- latest snapshot, 'failed' = nothing written (fetch / shape error)
  status       text NOT NULL CHECK (status IN ('stored', 'unchanged', 'failed')),
  snapshot_id  bigint REFERENCES phs_kpi_snapshot (id),
  -- short technical code only (HTTP status / error class), never a message
  error_code   text,
  started_at   timestamptz NOT NULL,
  finished_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT phs_kpi_sync_log_fy_ck CHECK (fiscal_year BETWEEN 2560 AND 2700),
  CONSTRAINT phs_kpi_sync_log_error_ck CHECK (error_code IS NULL OR char_length(error_code) <= 100),
  CONSTRAINT phs_kpi_sync_log_snapshot_ck CHECK ((status = 'failed') = (snapshot_id IS NULL))
);

CREATE INDEX phs_kpi_sync_log_fy_idx ON phs_kpi_sync_log (fiscal_year, finished_at DESC);

-- Append-only: no UPDATE / DELETE for any role (same rule as 003 / 004).
CREATE FUNCTION erp_phs_kpi_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'table % is append-only', TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER phs_kpi_snapshot_guard
  BEFORE UPDATE OR DELETE ON phs_kpi_snapshot
  FOR EACH ROW EXECUTE FUNCTION erp_phs_kpi_guard();

CREATE TRIGGER phs_kpi_sync_log_guard
  BEFORE UPDATE OR DELETE ON phs_kpi_sync_log
  FOR EACH ROW EXECUTE FUNCTION erp_phs_kpi_guard();

-- App account (setup.sql default privileges gave SELECT/INSERT/UPDATE/DELETE):
-- SELECT + INSERT only.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bkh_erp_app') THEN
    EXECUTE 'REVOKE ALL ON TABLE phs_kpi_snapshot, phs_kpi_sync_log FROM bkh_erp_app';
    EXECUTE 'GRANT SELECT, INSERT ON TABLE phs_kpi_snapshot, phs_kpi_sync_log TO bkh_erp_app';
    EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE phs_kpi_snapshot_id_seq, phs_kpi_sync_log_id_seq TO bkh_erp_app';
  END IF;
END
$$;
