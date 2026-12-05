-- 004: (1) keep the ORIGINAL uploaded files of each strategy import, so
-- an admin can download exactly what was imported; (2) a new version
-- kind 'baseline' = back to the verified static dataset shipped with the
-- code (a new row like every other change; history is never rewritten).
-- PostgreSQL 14+. Runs in one transaction with search_path = erp.
--
-- Files may contain staff names (the hospital's tracking sheets), so they
-- are downloadable by web admins only (GET /api/kpi/strategy/files/{id})
-- and never listed with their contents. No patient data.

-- (2) kind 'baseline' -------------------------------------------------------
-- 003 declared the kind CHECK inline (auto-named strategy_dataset_kind_check).
-- strategy_dataset_restore_ck already forces restored_from NULL for any
-- kind other than 'restore', so a baseline row cannot point at a version.
ALTER TABLE strategy_dataset DROP CONSTRAINT strategy_dataset_kind_check;
ALTER TABLE strategy_dataset
  ADD CONSTRAINT strategy_dataset_kind_ck CHECK (kind IN ('import', 'restore', 'baseline'));

-- (1) original files --------------------------------------------------------
-- One row per uploaded file of an import version, written in the SAME
-- transaction as the strategy_dataset row. A restore does not copy files:
-- the app follows restored_from back to the import version.
CREATE TABLE strategy_file (
  id          bigserial PRIMARY KEY,
  dataset_id  bigint NOT NULL REFERENCES strategy_dataset (id),
  file_name   text NOT NULL,
  size        integer NOT NULL,
  -- hex SHA-256 of content, checked by the database itself
  sha256      text NOT NULL,
  content     bytea NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT strategy_file_name_ck CHECK (char_length(file_name) BETWEEN 1 AND 255),
  -- 5 MB per file = MAX_FILE_BYTES of the importer
  CONSTRAINT strategy_file_content_size_ck CHECK (octet_length(content) BETWEEN 1 AND 5242880),
  CONSTRAINT strategy_file_size_ck CHECK (size = octet_length(content)),
  CONSTRAINT strategy_file_sha256_ck CHECK (sha256 = encode(sha256(content), 'hex'))
);

CREATE INDEX strategy_file_dataset_idx ON strategy_file (dataset_id, id);

-- .xlsx is already zip-compressed: store out of line without recompressing.
ALTER TABLE strategy_file ALTER COLUMN content SET STORAGE EXTERNAL;

-- Append-only: no UPDATE / DELETE for any role (same rule as 003).
CREATE FUNCTION erp_strategy_file_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'table % is append-only', TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER strategy_file_guard
  BEFORE UPDATE OR DELETE ON strategy_file
  FOR EACH ROW EXECUTE FUNCTION erp_strategy_file_guard();

-- App account (setup.sql default privileges gave SELECT/INSERT/UPDATE/DELETE):
-- SELECT + INSERT only.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bkh_erp_app') THEN
    EXECUTE 'REVOKE ALL ON TABLE strategy_file FROM bkh_erp_app';
    EXECUTE 'GRANT SELECT, INSERT ON TABLE strategy_file TO bkh_erp_app';
    EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE strategy_file_id_seq TO bkh_erp_app';
  END IF;
END
$$;
