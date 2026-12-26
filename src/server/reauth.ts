import { pool } from "@/lib/db-pool";
import { verifyPassword } from "@/lib/password";
import { AttemptLimiter } from "@/server/attempt-limiter";

/** Global, because the auth route and the API routes may be bundled with their own copy of this module. */
export const passwordChecks = ((globalThis as { __zeitlotsePasswordChecks?: AttemptLimiter }).__zeitlotsePasswordChecks ??= new AttemptLimiter(5, 15 * 60_000));

export type Reauthentication = "ok" | "invalid" | "blocked";

/** Confirms a sensitive action with the current password; a stolen session alone is not enough. */
export async function confirmPassword(userId: string, password: string): Promise<Reauthentication> {
  if (passwordChecks.isBlocked(userId)) return "blocked";
  // Counted before the slow check, so that parallel guesses cannot all slip through.
  passwordChecks.record(userId);
  const result = await pool.query<{ password: string | null }>(
    "SELECT password FROM account WHERE user_id = $1 AND provider_id = 'credential'",
    [userId],
  );
  const hash = result.rows[0]?.password;
  if (hash && await verifyPassword({ password, hash }).catch(() => false)) {
    passwordChecks.clear(userId);
    return "ok";
  }
  return "invalid";
}
