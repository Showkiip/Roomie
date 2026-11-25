-- The weekday a chore is done on, like a paper chore chart (0 = Monday … 6 = Sunday).
ALTER TABLE chore_list_items ADD COLUMN weekday smallint CHECK (weekday BETWEEN 0 AND 6);
