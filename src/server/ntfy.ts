import { randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { NtfyLook } from "@/domain/notification/texts";
import { pool } from "@/lib/db-pool";
import { postPublic } from "@/server/public-fetch";
import { decryptSecret, encryptSecret } from "@/server/secrets";

export type NtfyTarget = { server: string; topic: string; token?: string };

const TIMEOUT_MS = 15_000;

/** On a public server the topic works like a password. 18 random bytes give 24 letters, digits, "-" and "_", the only characters ntfy allows. */
export const suggestTopic = () => "zeitlotse-" + randomBytes(18).toString("base64url");

/** Undefined also if AUTH_SECRET has changed: the target is unreadable then and has to be entered again. */
export async function getNtfy(userId: string, db: Pool | PoolClient = pool): Promise<{ stored: string; target: NtfyTarget } | undefined> {
  const stored = (await db.query("SELECT ntfy FROM push_subscriptions WHERE user_id = $1 AND ntfy IS NOT NULL", [userId])).rows[0]?.ntfy as string | undefined;
  try { return stored ? { stored, target: JSON.parse(decryptSecret(stored)) } : undefined; } catch { return undefined; }
}

/** Replaces the previous target together with the messages still waiting for it. */
export async function saveNtfy(client: PoolClient, userId: string, target: NtfyTarget): Promise<void> {
  await deleteNtfy(client, userId);
  await client.query("INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, ntfy) VALUES ($1, $2, '', '', $3)", [userId, "ntfy:" + userId, encryptSecret(JSON.stringify(target))]);
}

/** Server and token stay. The row stays as well, because it remembers which events were already reported. */
export async function renewTopic(client: PoolClient, userId: string): Promise<NtfyTarget | null> {
  const current = await getNtfy(userId, client);
  if (!current) return null;
  const target = { ...current.target, topic: suggestTopic() };
  await client.query("UPDATE push_subscriptions SET ntfy = $2 WHERE user_id = $1 AND ntfy IS NOT NULL", [userId, encryptSecret(JSON.stringify(target))]);
  return target;
}

export async function deleteNtfy(client: PoolClient, userId: string): Promise<void> {
  await client.query("DELETE FROM push_subscriptions WHERE user_id = $1 AND ntfy IS NOT NULL", [userId]);
}

export async function sendNtfy(stored: string, { title, body, look }: { title: string; body: string; look?: NtfyLook }, post: typeof postPublic = postPublic): Promise<void> {
  const { server, topic, token } = JSON.parse(decryptSecret(stored)) as NtfyTarget;
  const appUrl = process.env.BETTER_AUTH_URL ?? "";
  // The phone loads the icon itself and opens the links, so both need the public address.
  const links = appUrl.startsWith("https://")
    ? { click: appUrl, icon: new URL("/icon-192.png", appUrl).href, actions: [{ action: "view", label: "Zeitlotse öffnen", url: appUrl, clear: true }] } : {};
  // As JSON to the root address: titles with umlauts are not reliable in headers.
  const status = await post(server + "/", { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    Buffer.from(JSON.stringify({ topic, title, message: body, ...look, ...links })), TIMEOUT_MS);
  if (status < 200 || status > 299) throw Object.assign(new Error("Der ntfy-Server hat die Nachricht abgelehnt."), { code: "NTFY", responseCode: status });
}
