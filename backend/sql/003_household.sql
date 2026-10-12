CREATE TABLE chores (
 id uuid PRIMARY KEY,
 apartment_id uuid NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
 title varchar(120) NOT NULL CHECK (length(trim(title)) > 0),
 assigned_to uuid REFERENCES members(id),
 due_date date,
 completed boolean NOT NULL DEFAULT false,
 created_by uuid NOT NULL REFERENCES members(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chores_apartment_idx ON chores(apartment_id, due_date);

CREATE TABLE expenses (
 id uuid PRIMARY KEY,
 apartment_id uuid NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
 description varchar(120) NOT NULL,
 total_minor integer NOT NULL CHECK (total_minor > 0 AND total_minor <= 100000000),
 paid_by uuid NOT NULL REFERENCES members(id),
 created_by uuid NOT NULL REFERENCES members(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX expenses_apartment_idx ON expenses(apartment_id, created_at);
CREATE TABLE expense_shares (
 expense_id uuid NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
 member_id uuid NOT NULL REFERENCES members(id),
 amount_minor integer NOT NULL CHECK (amount_minor >= 0),
 PRIMARY KEY (expense_id, member_id)
);
CREATE TABLE settlements (
 id uuid PRIMARY KEY,
 apartment_id uuid NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
 from_member uuid NOT NULL REFERENCES members(id),
 to_member uuid NOT NULL REFERENCES members(id),
 amount_minor integer NOT NULL CHECK (amount_minor > 0 AND amount_minor <= 100000000),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (from_member <> to_member)
);
CREATE INDEX settlements_apartment_idx ON settlements(apartment_id);
CREATE TABLE contributions (
 id uuid PRIMARY KEY,
 apartment_id uuid NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
 title varchar(120) NOT NULL,
 target_minor integer NOT NULL CHECK (target_minor > 0 AND target_minor <= 100000000),
 created_by uuid NOT NULL REFERENCES members(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contributions_apartment_idx ON contributions(apartment_id);
CREATE TABLE contribution_entries (
 id uuid PRIMARY KEY,
 contribution_id uuid NOT NULL REFERENCES contributions(id) ON DELETE CASCADE,
 member_id uuid NOT NULL REFERENCES members(id),
 amount_minor integer NOT NULL CHECK (amount_minor > 0 AND amount_minor <= 100000000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contribution_entries_fund_idx ON contribution_entries(contribution_id);
CREATE TABLE receipts (
 id uuid PRIMARY KEY,
 apartment_id uuid NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
 description varchar(120) NOT NULL,
 paid_by uuid NOT NULL REFERENCES members(id),
 created_by uuid NOT NULL REFERENCES members(id),
 expense_id uuid UNIQUE REFERENCES expenses(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX receipts_apartment_idx ON receipts(apartment_id);
CREATE TABLE receipt_items (
 id uuid PRIMARY KEY,
 receipt_id uuid NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
 name varchar(120) NOT NULL,
 amount_minor integer NOT NULL CHECK (amount_minor > 0 AND amount_minor <= 100000000),
 position integer NOT NULL
);
CREATE INDEX receipt_items_receipt_idx ON receipt_items(receipt_id);
CREATE TABLE receipt_claims (
 item_id uuid NOT NULL REFERENCES receipt_items(id) ON DELETE CASCADE,
 member_id uuid NOT NULL REFERENCES members(id),
 PRIMARY KEY (item_id, member_id)
);
-- The request and its result commit with the financial entry. Retries cannot
-- double-charge, and a key reused with different input is rejected.
CREATE TABLE financial_requests (
 member_id uuid NOT NULL REFERENCES members(id),
 request_id uuid NOT NULL,
 payload_hash char(64) NOT NULL,
 status integer NOT NULL,
 response jsonb NOT NULL,
 PRIMARY KEY (member_id, request_id)
);
