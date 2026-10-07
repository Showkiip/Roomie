-- Foundation only. Remaining feature tables are designed in docs/API_AND_DATA.md.
CREATE TABLE apartments (
 id uuid PRIMARY KEY,
 name varchar(80) NOT NULL CHECK (length(trim(name)) > 0),
 invite_code varchar(16) NOT NULL UNIQUE,
 currency char(3) NOT NULL DEFAULT 'CZK',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE members (
 id uuid PRIMARY KEY,
 apartment_id uuid NOT NULL REFERENCES apartments(id),
 display_name varchar(60) NOT NULL CHECK (length(trim(display_name)) > 0),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX members_apartment_idx ON members(apartment_id);
CREATE TABLE sessions (
 token_hash char(64) PRIMARY KEY,
 member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
