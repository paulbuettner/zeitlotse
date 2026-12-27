import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "@/lib/db-pool";
import { renderMail } from "@/lib/mail-layout";
import { getAdminSettings } from "@/server/admin-settings";
import { errorCode, sendMail } from "@/server/mail";

const DAYS = 7;
export const hashInvitation = (token: string) => createHash("sha256").update(token).digest("hex");

/** A new link replaces the one sent before. */
export async function createInvitation(client: PoolClient, userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await client.query(
    `INSERT INTO account_invitations (user_id, token_hash, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))
     ON CONFLICT (user_id) DO UPDATE SET token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at`,
    [userId, hashInvitation(token), DAYS],
  );
  return token;
}

const base = () => (process.env.BETTER_AUTH_URL || "http://localhost:3180").replace(/\/$/, "");

/** An invitation leads to a private account unless an employer manages it. People name private accounts themselves. */
export async function isPrivateInvitation(token: string): Promise<boolean> {
  return Boolean((await pool.query("SELECT 1 FROM account_invitations i JOIN app_users u ON u.id = i.user_id WHERE i.token_hash = $1 AND u.employer_from IS NULL", [hashInvitation(token)])).rowCount);
}

/** After the commit: the account stays when the mail server refuses, and the invitation can be sent again. */
export const trySendInvitation = (userId: string, token: string): Promise<boolean> => sendInvitation(userId, token)
  .then(() => true, (error) => { console.error("[Zeitlotse] Einladung nicht verschickt:", errorCode(error)); return false; });

async function sendInvitation(userId: string, token: string) {
  const { email, managed } = (await pool.query("SELECT email, employer_from IS NOT NULL AS managed FROM app_users WHERE id = $1", [userId])).rows[0];
  const employer = (await getAdminSettings()).privacy.name;
  await sendMail(email, renderMail({
    subject: "Dein Zugang zur Zeiterfassung", title: "Willkommen bei Zeitlotse",
    text: managed ? [
      employer + " hat für dich ein Konto zur Arbeitszeiterfassung angelegt. Lege ein Passwort fest, dann kannst du stempeln.",
      "Die Administratoren dort sehen und verwalten deine Buchungen, Pausen, Salden, dein Arbeitszeitmodell sowie Urlaub und Abwesenheiten. Deine Notizen sehen sie nicht. Jeder Zugriff wird protokolliert und ist für dich sichtbar.",
    ] : [
      "Du wurdest eingeladen, deine Arbeitszeiten mit Zeitlotse zu erfassen. Lege deinen Namen und ein Passwort fest, dann kannst du loslegen.",
      "Andere Nutzer und Administratoren sehen deine Zeiten in der App nicht. Hast du die Einladung nicht erwartet, ignoriere diese E-Mail.",
    ],
    action: { label: managed ? "Passwort festlegen" : "Konto einrichten", url: base() + "/invitation?token=" + token },
    note: "Der Link gilt " + DAYS + " Tage. Danach kann " + (managed ? "dein Arbeitgeber" : "die Administration") + " dir einen neuen schicken.",
    noteLink: { label: "Datenschutzhinweise", url: base() + "/privacy" },
  }), { timeoutMs: 15_000 });
}
