-- A removed roommate stays in the history (bills, payments, finished chores) but no longer
-- appears in the apartment, cannot sign in and cannot be given new chores or bills.
ALTER TABLE members ADD COLUMN removed_at timestamptz;
