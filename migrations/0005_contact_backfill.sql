-- 0005_contact_backfill — rows stored before 0004 carry the message in the
-- 0001 shape (bare name/email/message columns, NULL path, NULL payload), so
-- the owner's inbox reader (SELECT id, path, payload, created_at) sees them
-- as blank entries and JSON.parse(payload) has nothing to read. Copy the
-- message into the platform shape from the columns that hold it. The form
-- has only ever lived on /contact/, so that is the honest path. Idempotent:
-- rows already in the platform shape are left alone.
UPDATE shipsite_contact_messages
SET path = COALESCE(path, '/contact/'),
    payload = COALESCE(payload, json_object('name', name, 'email', email, 'message', message))
WHERE path IS NULL OR payload IS NULL;
