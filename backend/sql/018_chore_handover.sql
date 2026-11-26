-- Chores a roommate assigns by hand. When a turn is ticked done, Roomie creates the next
-- turn for the next roommate in handover_member_ids. Date-based repeats keep using chore_series.
ALTER TABLE chores ADD COLUMN handover_member_ids uuid[];
ALTER TABLE chores ADD COLUMN handover_days integer;
ALTER TABLE chores ADD COLUMN handover_from uuid REFERENCES chores(id) ON DELETE SET NULL;
ALTER TABLE chores ADD CONSTRAINT chores_handover_check CHECK (
  (handover_member_ids IS NULL AND handover_days IS NULL) OR
  (series_id IS NULL AND handover_days BETWEEN 1 AND 365 AND array_length(handover_member_ids, 1) BETWEEN 1 AND 20)
);
-- One follow-up turn per finished turn, so completing twice cannot duplicate the chore.
CREATE UNIQUE INDEX chores_handover_from_idx ON chores (handover_from) WHERE handover_from IS NOT NULL;
