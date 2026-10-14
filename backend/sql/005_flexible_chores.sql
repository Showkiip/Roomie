ALTER TABLE chore_series DROP CONSTRAINT chore_series_interval_days_check;
ALTER TABLE chore_series ADD COLUMN interval_months integer NOT NULL DEFAULT 0;
ALTER TABLE chore_series ADD COLUMN assignment_mode text NOT NULL DEFAULT 'rotate' CHECK (assignment_mode IN ('rotate','together'));
ALTER TABLE chore_series ADD CONSTRAINT chore_series_frequency_check CHECK (
 (interval_months=0 AND interval_days IN (1,7,14)) OR (interval_months=1 AND interval_days=0)
);
ALTER TABLE chores ADD COLUMN assigned_member_ids uuid[] NOT NULL DEFAULT '{}';
UPDATE chores SET assigned_member_ids=ARRAY[assigned_to] WHERE assigned_to IS NOT NULL;
ALTER TABLE chores ADD COLUMN assignment_changed_by uuid REFERENCES members(id);
ALTER TABLE chores ADD COLUMN assignment_changed_at timestamptz;
ALTER TABLE chores ADD COLUMN assignment_reason varchar(160);
CREATE TABLE chore_assignment_changes (
 id uuid PRIMARY KEY,
 chore_id uuid NOT NULL REFERENCES chores(id) ON DELETE CASCADE,
 from_member_ids uuid[] NOT NULL,
 to_member_ids uuid[] NOT NULL,
 changed_by uuid NOT NULL REFERENCES members(id),
 reason varchar(160) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
