exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE short_urls
      ADD COLUMN IF NOT EXISTS user_id uuid,
      ADD COLUMN IF NOT EXISTS expires_at timestamptz,
      ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS is_custom boolean NOT NULL DEFAULT false;

    CREATE INDEX IF NOT EXISTS short_urls_user_id_created_at_idx
      ON short_urls (user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS click_events (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      event_id uuid UNIQUE NOT NULL,
      short_id text NOT NULL REFERENCES short_urls (short_id) ON DELETE CASCADE,
      clicked_at timestamptz NOT NULL DEFAULT now(),
      referrer_domain text,
      device text,
      browser text
    );

    CREATE INDEX IF NOT EXISTS click_events_short_id_clicked_at_idx
      ON click_events (short_id, clicked_at);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP INDEX IF EXISTS click_events_short_id_clicked_at_idx;
    DROP TABLE IF EXISTS click_events;
    DROP INDEX IF EXISTS short_urls_user_id_created_at_idx;
    ALTER TABLE short_urls
      DROP COLUMN IF EXISTS user_id,
      DROP COLUMN IF EXISTS expires_at,
      DROP COLUMN IF EXISTS is_active,
      DROP COLUMN IF EXISTS is_custom;
  `);
};
