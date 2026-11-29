-- 0003_shipsite_events — the site's measurement store (owner-accounts.md
-- "Events"): one row per reported event (page_view, task_start,
-- task_complete, export). No visitor identifier and nothing about the
-- visitor's input or output goes in the table (prd.md: anonymous aggregate
-- counting). Rate limiting counts in Worker memory, keyed by the QA visit
-- header when present, else the connecting IP — the same pattern the contact
-- route uses; nothing about the visitor is stored. Applied by hand with
--   npx wrangler d1 migrations apply stitchpano-preview --env preview --remote
--   npx wrangler d1 migrations apply stitchpano-prod --env production --remote
CREATE TABLE IF NOT EXISTS shipsite_events (id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL, props TEXT NOT NULL, occurred_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at ON shipsite_events (occurred_at);
