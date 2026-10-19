ALTER TABLE chore_series DROP CONSTRAINT chore_series_assignment_mode_check;
ALTER TABLE chore_series ADD CONSTRAINT chore_series_assignment_mode_check CHECK (assignment_mode IN ('rotate','together','fixed'));
ALTER TABLE chore_series ADD COLUMN version integer NOT NULL DEFAULT 1;

ALTER TABLE chores ADD COLUMN regular_member_ids uuid[] NOT NULL DEFAULT '{}';
-- Preserve the original responsibility when an existing turn has a substitute.
UPDATE chores c SET regular_member_ids=COALESCE(
  (SELECT a.from_member_ids FROM chore_assignment_changes a WHERE a.chore_id=c.id ORDER BY a.created_at,a.id LIMIT 1),
  c.assigned_member_ids
);
