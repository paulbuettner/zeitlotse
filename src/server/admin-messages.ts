import type { PoolClient } from "pg";
import { pool } from "@/lib/db-pool";
import { getRuntimeSmtpConfig } from "@/server/admin-settings";
import { ApiError } from "@/server/api";

export const messageChannels = ["push", "email", "ntfy"] as const;
export type MessageChannel = (typeof messageChannels)[number];
export type AdminMessage = { id: string; title: string; body: string; channels: MessageChannel[]; /** Null: everyone. */ userIds: string[] | null };
/** Numbers only: who can be reached how is not the administrator's business. */
export type SentMessage = { id: string; title: string; channels: MessageChannel[]; createdAt: string; recipients: number; sent: number; waiting: number; failed: number };

const mailReady = async () => Boolean(await getRuntimeSmtpConfig().catch(() => null));

export async function listMessages(): Promise<{ mailReady: boolean; messages: SentMessage[] }> {
  const { rows } = await pool.query(
    `SELECT m.id, m.title, m.channels, m.created_at AS "createdAt", m.recipients, count(*) FILTER (WHERE o.status = 'sent')::int AS sent,
       count(*) FILTER (WHERE o.status = 'pending')::int AS waiting, count(*) FILTER (WHERE o.status IN ('failed', 'cancelled'))::int AS failed
     FROM admin_messages m LEFT JOIN notification_outbox o ON o.message_id = m.id GROUP BY m.id ORDER BY m.created_at DESC LIMIT 20`,
  );
  return { mailReady: await mailReady(), messages: rows };
}

/**
 * Puts the message into the outbox, whatever reminders a person has turned on: it is news about the installation.
 * Push and ntfy only reach those who set them up. Returns the number of accounts, or null if this message was sent before.
 */
export async function enqueueMessage(client: PoolClient, { id, title, body, channels, userIds }: AdminMessage): Promise<number | null> {
  if (channels.includes("email") && !await mailReady()) throw new ApiError("Der E-Mail-Versand ist nicht eingerichtet. Wähle einen anderen Weg oder trage zuerst den Mailserver ein.");
  if (!(await client.query("INSERT INTO admin_messages (id, title, body, channels) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING", [id, title, body, channels])).rowCount) return null;
  const { rows } = await client.query(
    `INSERT INTO notification_outbox (user_id, event, local_date, subscription_id, message_id)
     SELECT u.id, 'admin_message', (now() AT TIME ZONE u.timezone)::date, target.id, $1 FROM app_users u
     CROSS JOIN LATERAL (SELECT NULL::uuid AS id WHERE 'email' = ANY($2::text[])
       UNION ALL SELECT p.id FROM push_subscriptions p WHERE p.user_id = u.id AND CASE WHEN p.ntfy IS NULL THEN 'push' ELSE 'ntfy' END = ANY($2::text[])) target
     WHERE u.email_verified AND u.locked_at IS NULL AND ($3::uuid[] IS NULL OR u.id = ANY($3::uuid[]))
     RETURNING user_id`,
    [id, channels, userIds],
  );
  const recipients = new Set(rows.map((row) => row.user_id)).size;
  if (!recipients) throw new ApiError("Auf den gewählten Wegen ist niemand erreichbar. Push und ntfy muss jede Person selbst einrichten.");
  await client.query("UPDATE admin_messages SET recipients = $2 WHERE id = $1", [id, recipients]);
  return recipients;
}
