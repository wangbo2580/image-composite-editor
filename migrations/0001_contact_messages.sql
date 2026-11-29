-- 0001_contact_messages — the site's only store: the contact form's messages
-- (backend-contract.md, data_stores[0]). Applied by hand with
--   npx wrangler d1 migrations apply DB --env preview --remote
--   npx wrangler d1 migrations apply DB --env production --remote
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id TEXT PRIMARY KEY, name TEXT, email TEXT NOT NULL, message TEXT NOT NULL, ip_hash TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_contact_created_at ON shipsite_contact_messages (created_at);
