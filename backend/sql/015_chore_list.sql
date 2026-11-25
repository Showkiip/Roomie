-- The household's chore names, gathered first and assigned together later.
CREATE TABLE chore_list_items (
 id uuid PRIMARY KEY,
 apartment_id uuid NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
 title varchar(120) NOT NULL CHECK (length(trim(title)) > 0),
 created_by uuid NOT NULL REFERENCES members(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX chore_list_items_title_idx ON chore_list_items (apartment_id, lower(title));
