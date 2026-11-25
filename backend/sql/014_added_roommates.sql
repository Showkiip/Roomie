-- Roommates added by name before they have the app. Joining with the same name claims the profile.
ALTER TABLE members ADD COLUMN added_by uuid REFERENCES members(id);
ALTER TABLE members ADD COLUMN claimed_at timestamptz;
