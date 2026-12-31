ALTER TABLE ekart_online_rooms ADD COLUMN layout_revision TEXT NOT NULL DEFAULT 'legacy' CHECK(layout_revision IN ('legacy','wide'));
