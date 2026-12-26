import { describe, expect, it } from "vitest";
// @ts-expect-error Plain JavaScript module used by the container entry point.
import { connectPatiently, resolveStartSettings } from "../../scripts/start-settings.mjs";

const env = { BETTER_AUTH_URL: "https://neu.example", WEBAUTHN_RP_ID: "neu.example", TRUSTED_ORIGINS: "" };

describe("connectPatiently", () => {
  const database = (errors: Array<{ code: string }>) => {
    let attempts = 0;
    const create = () => ({ on() {}, async end() {}, async connect() { const error = errors[attempts++]; if (error) throw error; } });
    return { create, attempts: () => attempts };
  };

  it("waits for a database that starts later than the app", async () => {
    const { create, attempts } = database([{ code: "ECONNREFUSED" }, { code: "57P03" }]);
    await connectPatiently(create, { pauseMs: 1 });
    expect(attempts()).toBe(3);
  });

  it("gives up at once with wrong credentials and after the waiting time", async () => {
    const wrong = database([{ code: "28P01" }]);
    await expect(connectPatiently(wrong.create, { pauseMs: 1 })).rejects.toMatchObject({ code: "28P01" });
    expect(wrong.attempts()).toBe(1);
    await expect(connectPatiently(database([{ code: "ECONNREFUSED" }]).create, { waitMs: 0 })).rejects.toMatchObject({ code: "ECONNREFUSED" });
  });
});

describe("resolveStartSettings", () => {
  it("uses .env when nothing is stored", () => {
    expect(resolveStartSettings(env, new Map())).toEqual({ environment: {}, store: {}, remove: [], warnings: [] });
  });

  it("keeps a stored value on the first start after the update and remembers .env", () => {
    const result = resolveStartSettings(env, new Map([["better_auth_url", "https://alt.example"]]));
    expect(result.environment).toEqual({ BETTER_AUTH_URL: "https://alt.example" });
    expect(result.store).toEqual({ env_seen_better_auth_url: "https://neu.example" });
    expect(result.warnings).toHaveLength(1);
  });

  it("lets .env win as soon as it was changed", () => {
    const stored = new Map([["better_auth_url", "https://alt.example"], ["env_seen_better_auth_url", "https://vorher.example"]]);
    const result = resolveStartSettings(env, stored);
    expect(result.environment).toEqual({});
    expect(result.remove).toEqual(["better_auth_url", "env_seen_better_auth_url"]);
  });

  it("drops stored duplicates of .env", () => {
    expect(resolveStartSettings(env, new Map([["webauthn_rp_id", "neu.example"]])).remove).toContain("webauthn_rp_id");
  });
});
