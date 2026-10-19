ALTER TABLE chores ADD COLUMN description varchar(500) NOT NULL DEFAULT '';
ALTER TABLE chores ADD COLUMN completed_by uuid REFERENCES members(id);
ALTER TABLE chores ADD COLUMN completed_at timestamptz;
ALTER TABLE chores ADD COLUMN deleted_at timestamptz;
ALTER TABLE chores ADD COLUMN version integer NOT NULL DEFAULT 1;
ALTER TABLE chore_series ADD COLUMN description varchar(500) NOT NULL DEFAULT '';

CREATE TABLE chore_activity (
 id uuid PRIMARY KEY,
 chore_id uuid NOT NULL REFERENCES chores(id) ON DELETE CASCADE,
 member_id uuid NOT NULL REFERENCES members(id),
 kind text NOT NULL CHECK (kind IN ('comment','completed','reopened','updated','deleted','restored','reminder','assignment')),
 message varchar(500) NOT NULL DEFAULT '',
 target_member_ids uuid[] NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chore_activity_chore_idx ON chore_activity(chore_id, created_at);
CREATE INDEX chore_activity_reminder_idx ON chore_activity(chore_id, member_id, created_at) WHERE kind='reminder';
