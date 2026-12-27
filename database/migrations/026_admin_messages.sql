-- Messages an administrator writes to accounts. They go through the outbox like every other notification,
-- one entry per receiver, and are deleted together with their entries.
CREATE TABLE IF NOT EXISTS admin_messages (
  -- Chosen by the browser, so that a repeated request does not send the message twice.
  id uuid PRIMARY KEY,
  title text NOT NULL,
  body text NOT NULL,
  channels text[] NOT NULL,
  -- Number of accounts it was sent to.
  recipients integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE notification_outbox ADD COLUMN IF NOT EXISTS message_id uuid REFERENCES admin_messages(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS notification_outbox_message_idx ON notification_outbox(message_id) WHERE message_id IS NOT NULL;
ALTER TABLE notification_outbox DROP CONSTRAINT IF EXISTS notification_outbox_event_check;
ALTER TABLE notification_outbox ADD CONSTRAINT notification_outbox_event_check
  CHECK (event IN ('missing_day', 'open_interval', 'balance', 'day_closed', 'target_reached', 'admin_message') AND (event = 'admin_message') = (message_id IS NOT NULL));
-- Several messages on one day are fine, a reminder still comes once.
ALTER TABLE notification_outbox DROP CONSTRAINT IF EXISTS notification_outbox_target_key;
ALTER TABLE notification_outbox ADD CONSTRAINT notification_outbox_target_key UNIQUE NULLS NOT DISTINCT (user_id, event, local_date, subscription_id, message_id);
