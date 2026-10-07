CREATE TABLE shopping_items (
 id uuid PRIMARY KEY,
 apartment_id uuid NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
 name varchar(120) NOT NULL CHECK (length(trim(name)) > 0),
 purchased boolean NOT NULL DEFAULT false,
 created_by uuid NOT NULL REFERENCES members(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shopping_items_apartment_idx ON shopping_items(apartment_id, created_at);
