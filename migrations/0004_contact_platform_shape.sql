-- 0004_contact_platform_shape — the owner's Studio inbox reads the contact
-- messages in the platform contact contract's row shape (owner-accounts.md,
-- "Contact form"): id TEXT PRIMARY KEY holding "msg_" + 16 hex, path TEXT the
-- page the message was sent from, payload TEXT one JSON object with the
-- form's fields (name, email, message, any others), created_at TEXT an ISO
-- time. 0001's direct columns stay: the route keeps rate-limiting on ip_hash
-- and the site's own contract reads name/email/message directly.
ALTER TABLE shipsite_contact_messages ADD COLUMN path TEXT;
ALTER TABLE shipsite_contact_messages ADD COLUMN payload TEXT;
