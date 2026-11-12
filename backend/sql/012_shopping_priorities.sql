ALTER TABLE shopping_items
  ADD COLUMN priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('high', 'normal', 'low')),
  ADD COLUMN purchased_by uuid REFERENCES members(id) ON DELETE SET NULL,
  ADD COLUMN purchased_at timestamptz;
