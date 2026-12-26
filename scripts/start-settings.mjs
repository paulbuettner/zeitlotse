/**
 * Earlier versions stored these values through the admin UI, where they silently overrode .env.
 * They now belong to .env. A stored value stays active until its .env entry is changed for the
 * first time, so an update never changes the login address of a running installation.
 */
const KEYS = {
  BETTER_AUTH_URL: "better_auth_url",
  WEBAUTHN_RP_ID: "webauthn_rp_id",
  TRUSTED_ORIGINS: "trusted_origins",
};

/**
 * After a server restart the database may take longer than the app. Starting without the stored values would
 * then silently switch the login address, so the app waits. Wrong credentials do not get better by waiting.
 */
export async function connectPatiently(createClient, { waitMs = 60_000, pauseMs = 2_000 } = {}) {
  const deadline = Date.now() + waitMs;
  for (;;) {
    // A client cannot connect a second time.
    const client = createClient();
    // Without a listener, a lost connection would end the process instead of reaching the caller.
    client.on("error", () => {});
    try {
      await client.connect();
      return client;
    } catch (error) {
      await client.end().catch(() => {});
      if (/^(28|3D)/.test(error?.code ?? "") || Date.now() + pauseMs > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, pauseMs));
    }
  }
}

export function resolveStartSettings(env, stored) {
  const result = { environment: {}, store: {}, remove: [], warnings: [] };
  for (const [name, key] of Object.entries(KEYS)) {
    const legacy = stored.get(key);
    if (legacy === undefined) continue;
    const configured = env[name] ?? "";
    const seenKey = "env_seen_" + key;
    const seen = stored.get(seenKey);
    if (legacy === configured || (seen !== undefined && seen !== configured)) {
      result.remove.push(key, seenKey);
      continue;
    }
    result.environment[name] = legacy;
    if (seen === undefined) result.store[seenKey] = configured;
    result.warnings.push(`${name} stammt noch aus der alten Administration (${legacy}). Trage den Wert in die .env ein; ab der nächsten Änderung dort gilt nur noch die .env.`);
  }
  return result;
}
