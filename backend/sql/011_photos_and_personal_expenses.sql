CREATE TABLE personal_expenses (
 id uuid PRIMARY KEY,
 member_id uuid NOT NULL REFERENCES members(id),
 description varchar(120) NOT NULL,
 amount_minor integer NOT NULL CHECK (amount_minor BETWEEN 1 AND 100000000),
 spent_on date NOT NULL,
 notes varchar(500) NOT NULL DEFAULT '',
 version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX personal_expenses_member_date_idx ON personal_expenses(member_id,spent_on);
CREATE TABLE household_photos (
 id uuid PRIMARY KEY,
 expense_id uuid UNIQUE REFERENCES expenses(id) ON DELETE CASCADE,
 shopping_item_id uuid UNIQUE REFERENCES shopping_items(id) ON DELETE CASCADE,
 personal_expense_id uuid UNIQUE REFERENCES personal_expenses(id) ON DELETE CASCADE,
 image bytea CHECK (octet_length(image) BETWEEN 1 AND 768000),
 mime_type text CHECK (mime_type IN ('image/jpeg','image/png','image/webp')),
 version integer NOT NULL DEFAULT 1,
 CHECK ((image IS NULL)=(mime_type IS NULL)),
 CHECK (num_nonnulls(expense_id,shopping_item_id,personal_expense_id)=1)
);
