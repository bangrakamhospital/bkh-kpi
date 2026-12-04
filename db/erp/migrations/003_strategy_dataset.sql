-- 003: versions of the strategy & HA dataset (/strategy) imported by
-- admins from the hospital's Excel / CSV sheets.
-- PostgreSQL 14+. Runs in one transaction with search_path = erp.
--
-- Every import / restore is a NEW row (history is never rewritten); the
-- row shown on /strategy is the single one with active = true. No row
-- active -> the app shows the static dataset shipped with the code.
-- `data` = StrategyDashboardData without `source` (aggregates only, no
-- patient data). Uploaded file contents are never stored, only names.

CREATE TABLE strategy_dataset (
  id            bigserial PRIMARY KEY,
  data          jsonb NOT NULL,
  file_names    text[] NOT NULL DEFAULT '{}',
  note          text NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('import', 'restore')),
  restored_from bigint REFERENCES strategy_dataset (id),
  created_by    text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  active        boolean NOT NULL DEFAULT false,
  CONSTRAINT strategy_dataset_data_object_ck CHECK (jsonb_typeof(data) = 'object'),
  -- The dataset is ~200 KB today; 2 MB leaves room without letting a
  -- runaway import bloat the table.
  CONSTRAINT strategy_dataset_data_size_ck CHECK (octet_length(data::text) < 2097152),
  CONSTRAINT strategy_dataset_files_ck CHECK (cardinality(file_names) <= 20),
  CONSTRAINT strategy_dataset_note_ck CHECK (char_length(note) <= 500),
  CONSTRAINT strategy_dataset_created_by_ck CHECK (char_length(created_by) BETWEEN 1 AND 200),
  CONSTRAINT strategy_dataset_restore_ck CHECK ((kind = 'restore') = (restored_from IS NOT NULL))
);

-- At most one active version.
CREATE UNIQUE INDEX strategy_dataset_one_active_uniq ON strategy_dataset (active) WHERE active;
CREATE INDEX strategy_dataset_created_idx ON strategy_dataset (created_at DESC, id DESC);

-- Only `active` may change after insert (switching the active version);
-- rows are never deleted. Enforced for every role, not only the app.
CREATE FUNCTION erp_strategy_dataset_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'table % is append-only', TG_TABLE_NAME
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.data IS DISTINCT FROM OLD.data
     OR NEW.file_names IS DISTINCT FROM OLD.file_names
     OR NEW.note IS DISTINCT FROM OLD.note
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.restored_from IS DISTINCT FROM OLD.restored_from
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'only strategy_dataset.active may be updated'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER strategy_dataset_guard
  BEFORE UPDATE OR DELETE ON strategy_dataset
  FOR EACH ROW EXECUTE FUNCTION erp_strategy_dataset_guard();

-- App account (setup.sql default privileges gave SELECT/INSERT/UPDATE/DELETE):
-- SELECT + INSERT, UPDATE of `active` only, no DELETE.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bkh_erp_app') THEN
    EXECUTE 'REVOKE ALL ON TABLE strategy_dataset FROM bkh_erp_app';
    EXECUTE 'GRANT SELECT, INSERT ON TABLE strategy_dataset TO bkh_erp_app';
    EXECUTE 'GRANT UPDATE (active) ON TABLE strategy_dataset TO bkh_erp_app';
    EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE strategy_dataset_id_seq TO bkh_erp_app';
  END IF;
END
$$;
