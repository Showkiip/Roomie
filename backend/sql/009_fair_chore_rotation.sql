ALTER TABLE chore_series ADD COLUMN rotation_offset integer NOT NULL DEFAULT 0 CHECK (rotation_offset>=0);
ALTER TABLE chore_series ADD COLUMN points integer NOT NULL DEFAULT 1 CHECK (points BETWEEN 1 AND 10);
ALTER TABLE chores ADD COLUMN points integer NOT NULL DEFAULT 1 CHECK (points BETWEEN 1 AND 10);
