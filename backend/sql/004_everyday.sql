CREATE TABLE chore_series (
 id uuid PRIMARY KEY,
 apartment_id uuid NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
 title varchar(120) NOT NULL,
 start_date date NOT NULL,
 interval_days integer NOT NULL CHECK (interval_days IN (1, 7, 14)),
 rotation_member_ids uuid[] NOT NULL CHECK (cardinality(rotation_member_ids) BETWEEN 1 AND 100),
 generated_through date NOT NULL,
 active boolean NOT NULL DEFAULT true,
 created_by uuid NOT NULL REFERENCES members(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chore_series_apartment_idx ON chore_series(apartment_id);
ALTER TABLE chores ADD COLUMN series_id uuid REFERENCES chore_series(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX chores_series_date_unique ON chores(series_id, due_date) WHERE series_id IS NOT NULL;

ALTER TABLE expenses ADD COLUMN voided_at timestamptz;
ALTER TABLE expenses ADD COLUMN voided_by uuid REFERENCES members(id);
ALTER TABLE expenses ADD COLUMN correction_reason varchar(160);
ALTER TABLE settlements ADD COLUMN voided_at timestamptz;
ALTER TABLE settlements ADD COLUMN voided_by uuid REFERENCES members(id);
ALTER TABLE settlements ADD COLUMN correction_reason varchar(160);
ALTER TABLE contribution_entries ADD COLUMN voided_at timestamptz;
ALTER TABLE contribution_entries ADD COLUMN voided_by uuid REFERENCES members(id);
ALTER TABLE contribution_entries ADD COLUMN correction_reason varchar(160);

CREATE TABLE member_recovery (
 member_id uuid PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
 key_hash char(64) NOT NULL UNIQUE,
 request_id uuid,
 consumed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
