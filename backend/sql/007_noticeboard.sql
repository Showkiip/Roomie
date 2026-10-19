CREATE TABLE apartment_notes (
 id uuid PRIMARY KEY,
 apartment_id uuid NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
 member_id uuid NOT NULL REFERENCES members(id),
 body varchar(1000) NOT NULL CHECK (length(trim(body)) > 0),
 version integer NOT NULL DEFAULT 1,
 request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (member_id,request_id)
);
CREATE INDEX apartment_notes_apartment_idx ON apartment_notes(apartment_id,created_at);
