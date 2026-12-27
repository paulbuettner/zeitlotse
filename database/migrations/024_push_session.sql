-- The sign-in a device belongs to, so that signing the device out also ends its push messages.
-- Null for devices from before; the app fills it in the next time it is opened there. No foreign key:
-- a sign-in that merely ran out must not end the reminders.
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS session_id text;
