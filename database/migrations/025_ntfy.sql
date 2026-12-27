-- ntfy is one more receiver of push messages, at most one per account. Its row has the endpoint 'ntfy:<account>'
-- and no browser keys; server, topic and access token are encrypted, because whoever knows the topic can read along.
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS ntfy text;
