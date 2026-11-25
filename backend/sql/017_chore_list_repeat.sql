-- How often each chore on the list is done.
ALTER TABLE chore_list_items ADD COLUMN repeat varchar(12) NOT NULL DEFAULT 'weekly' CHECK (repeat IN ('daily','weekly','fortnightly','monthly'));
