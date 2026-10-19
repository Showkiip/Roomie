CREATE TABLE shopping_lists (
 id uuid PRIMARY KEY,
 apartment_id uuid NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
 name varchar(80) NOT NULL,
 tag varchar(30) NOT NULL DEFAULT '',
 is_default boolean NOT NULL DEFAULT false,
 created_by uuid REFERENCES members(id),
 version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX shopping_list_default_idx ON shopping_lists(apartment_id) WHERE is_default;
CREATE UNIQUE INDEX shopping_list_name_idx ON shopping_lists(apartment_id,lower(name));
INSERT INTO shopping_lists(id,apartment_id,name,is_default,created_by)
 SELECT gen_random_uuid(),a.id,'Household',true,(SELECT m.id FROM members m WHERE m.apartment_id=a.id ORDER BY m.created_at,m.id LIMIT 1) FROM apartments a;
ALTER TABLE shopping_items ADD COLUMN list_id uuid REFERENCES shopping_lists(id);
UPDATE shopping_items i SET list_id=l.id FROM shopping_lists l WHERE l.apartment_id=i.apartment_id AND l.is_default;
ALTER TABLE shopping_items ALTER COLUMN list_id SET NOT NULL;
ALTER TABLE shopping_items ADD COLUMN quantity varchar(40) NOT NULL DEFAULT '';
ALTER TABLE shopping_items ADD COLUMN notes varchar(500) NOT NULL DEFAULT '';
ALTER TABLE shopping_items ADD COLUMN version integer NOT NULL DEFAULT 1;
ALTER TABLE shopping_items ADD COLUMN sort_order integer NOT NULL DEFAULT 0;
ALTER TABLE shopping_items ADD COLUMN purchase_count integer NOT NULL DEFAULT 0;
UPDATE shopping_items SET purchase_count=1 WHERE purchased;
WITH ranked AS (SELECT id,row_number() OVER (PARTITION BY list_id ORDER BY created_at,id)::integer AS position FROM shopping_items)
 UPDATE shopping_items i SET sort_order=r.position FROM ranked r WHERE r.id=i.id;

ALTER TABLE apartment_notes ADD COLUMN pinned boolean NOT NULL DEFAULT false;
CREATE TABLE note_replies (
 id uuid PRIMARY KEY,
 note_id uuid NOT NULL REFERENCES apartment_notes(id) ON DELETE CASCADE,
 member_id uuid NOT NULL REFERENCES members(id),
 body varchar(1000) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX note_replies_note_idx ON note_replies(note_id,created_at);

CREATE TABLE household_events (
 id uuid PRIMARY KEY,
 apartment_id uuid NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
 created_by uuid NOT NULL REFERENCES members(id),
 title varchar(120) NOT NULL,
 description varchar(1000) NOT NULL DEFAULT '',
 event_date date NOT NULL,
 event_time varchar(5) NOT NULL DEFAULT '',
 location varchar(160) NOT NULL DEFAULT '',
 version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX household_events_apartment_idx ON household_events(apartment_id,event_date);
CREATE TABLE event_responses (
 event_id uuid NOT NULL REFERENCES household_events(id) ON DELETE CASCADE,
 member_id uuid NOT NULL REFERENCES members(id),
 response text NOT NULL CHECK (response IN ('going','maybe','declined')),
 PRIMARY KEY (event_id,member_id)
);
