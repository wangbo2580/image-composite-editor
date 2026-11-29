-- 0002_contact_ip_index — the rate limiter counts one IP's messages in the
-- last hour; give that query an index so it stays a lookup, not a scan.
CREATE INDEX IF NOT EXISTS idx_contact_ip_time ON shipsite_contact_messages (ip_hash, created_at);
