import { createHmac } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";
import { POST as changeUser } from "@/app/api/v1/admin/users/route";
import * as pushRoute from "@/app/api/v1/notifications/push/route";
import * as sessions from "@/app/api/v1/sessions/route";
import { POST as confirmPasskey } from "@/app/api/v1/passkey-confirm/route";
import { authRequest, call, configureSmtp, createUser, mails, ORIGIN, PASSWORD, pool, signIn, type TestUser } from "./helpers";

function base32Decode(value: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...value.replace(/=+$/, "")].map((char) => alphabet.indexOf(char).toString(2).padStart(5, "0")).join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

function totp(uri: string): string {
  const key = base32Decode(new URL(uri).searchParams.get("secret")!);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  const offset = digest[19] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 150));

beforeAll(async () => {
  process.env.SMTP_PASSWORD = "test";
  await configureSmtp();
});

describe("password login", () => {
  it("throttles failed logins per client without locking out the owner", async () => {
    const user = await createUser();
    const ip = "10.9.8.7";
    vi.useFakeTimers({ toFake: ["Date"] });
    for (let count = 0; count < 20; count++) {
      // Better Auth allows five a minute per IP and forgets them after a minute without a request.
      if (count % 5 === 0) vi.setSystemTime(Date.now() + 61_000);
      expect((await signIn(user.email, "falsches-passwort-123", ip)).status).toBe(401);
    }
    vi.setSystemTime(Date.now() + 61_000);
    const blocked = await signIn(user.email, PASSWORD, ip);
    vi.useRealTimers();
    expect(blocked.status).toBe(429);
    expect((await signIn(user.email)).status).toBe(200);
  });

  it("throttles failed logins per account even when every request uses another IP", async () => {
    const user = await createUser();
    const other = await createUser();
    // In parallel, so that counting after the slow check would let more of them through.
    const answers = await Promise.all(Array.from({ length: 120 }, () => signIn(user.email, "falsches-passwort-123")));
    expect(answers.filter(({ status }) => status === 401)).toHaveLength(100);
    expect((await signIn(user.email)).status).toBe(429);
    expect((await signIn(other.email)).status).toBe(200);
  });

  it("does not forget failed logins after a body of the wrong shape", async () => {
    const user = await createUser();
    await Promise.all(Array.from({ length: 99 }, () => signIn(user.email, "falsches-passwort-123")));
    expect((await authRequest("/sign-in/email", { email: user.email, password: 1 })).status).toBe(400);
    expect((await signIn(user.email)).status).toBe(429);
  });

  it("forgets failed logins only after the right password, not after a refused origin", async () => {
    const user = await createUser();
    const unconfirmed = await createUser();
    await pool.query("UPDATE app_users SET email_verified = false WHERE id = $1", [unconfirmed.id]);
    const guess = (email: string) => Promise.all(Array.from({ length: 99 }, () => signIn(email, "falsches-passwort-123")));
    const context = await auth.$context;
    const { skipOriginCheck } = context;
    // Better Auth turns this check off in tests.
    context.skipOriginCheck = false;
    try {
      await guess(user.email);
      const foreign = await authRequest("/sign-in/email", { email: user.email, password: "falsches-passwort-123" }, { origin: "https://evil.example" });
      expect(foreign).toMatchObject({ status: 403, body: { code: "INVALID_ORIGIN" } });
      expect((await signIn(user.email)).status).toBe(429);

      await guess(unconfirmed.email);
      expect((await signIn(unconfirmed.email)).status).toBe(403);
      expect((await signIn(unconfirmed.email, "falsches-passwort-123")).status).toBe(401);
      expect((await signIn(unconfirmed.email, "falsches-passwort-123")).status).toBe(401);
    } finally { context.skipOriginCheck = skipOriginCheck; }
  });
});

describe("password checks of a signed-in session", () => {
  it("keep their limit after a body of the wrong shape, which also signs nobody out", async () => {
    const user = await createUser();
    const other = await signIn(user.email);
    const guess = () => authRequest("/change-password", { currentPassword: "falsches-passwort-123", newPassword: PASSWORD + "2" }, { cookie: user.cookie });
    for (let count = 0; count < 4; count++) expect((await guess()).status).toBe(400);
    expect((await authRequest("/change-password", { currentPassword: 1, newPassword: PASSWORD + "2" }, { cookie: user.cookie })).status).toBe(400);
    expect((await guess()).status).toBe(429);
    expect((await authRequest("/two-factor/verify-totp", { code: 1 }, { cookie: user.cookie })).status).toBe(400);
    expect((await call(sessions.GET, { ...user, cookie: other.cookie }, "GET")).status).toBe(200);
  });

  it("cannot be used to guess the password", async () => {
    const user = await createUser();
    const open = new Request(ORIGIN + "/api/auth/verify-password", { method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: user.cookie }, body: JSON.stringify({ password: PASSWORD }) });
    expect((await auth.handler(open)).status).toBe(404);
    const wrong = { password: "falsches-passwort-123" };
    for (const [path, body] of [
      ["/two-factor/enable", { ...wrong, method: "totp" }], ["/two-factor/disable", wrong], ["/two-factor/generate-backup-codes", wrong],
      ["/change-password", { currentPassword: wrong.password, newPassword: PASSWORD + "2" }], ["/two-factor/enable", { ...wrong, method: "totp" }],
    ] as const) expect((await authRequest(path, body, { cookie: user.cookie })).status).toBe(400);
    expect((await authRequest("/two-factor/enable", { password: PASSWORD, method: "totp" }, { cookie: user.cookie })).status).toBe(429);
    // One limit for all ways of asking.
    expect((await call(confirmPasskey, user, "POST", { currentPassword: PASSWORD })).status).toBe(429);
  });

  it("does not count right passwords", async () => {
    const user = await createUser();
    for (let attempt = 0; attempt < 7; attempt++) expect((await authRequest("/two-factor/enable", { password: PASSWORD, method: "totp" }, { cookie: user.cookie })).status).toBe(200);
  });
});

describe("two-factor authentication", () => {
  it("does not let an e-mail code replace a configured authenticator app", async () => {
    const user = await createUser();
    const second = await signIn(user.email);
    const setup = await authRequest("/two-factor/enable", { password: PASSWORD, method: "totp" }, { cookie: user.cookie });
    expect(setup.status).toBe(200);
    const confirmed = await authRequest("/two-factor/verify-totp", { code: totp(setup.body.totpURI) }, { cookie: setup.cookie });
    expect(confirmed.status).toBe(200);

    // Older sessions end, the session that made the change continues.
    expect((await authRequest("/get-session", undefined, { cookie: second.cookie, method: "GET" })).body).toBeNull();
    expect((await authRequest("/get-session", undefined, { cookie: confirmed.cookie, method: "GET" })).body.user.id).toBe(user.id);

    const login = await signIn(user.email);
    expect(login.body).toMatchObject({ twoFactorRedirect: true, twoFactorMethods: ["totp"] });
    mails.length = 0;
    expect((await authRequest("/two-factor/send-otp", {}, { cookie: login.cookie })).status).toBe(403);
    expect((await authRequest("/two-factor/verify-otp", { code: "000000" }, { cookie: login.cookie })).status).toBe(403);
    await flush();
    expect(mails).toHaveLength(0);
    expect((await authRequest("/two-factor/verify-totp", { code: totp(setup.body.totpURI), trustDevice: true }, { cookie: login.cookie })).status).toBe(400);
    const done = await authRequest("/two-factor/verify-totp", { code: totp(setup.body.totpURI) }, { cookie: login.cookie });
    expect(done.status).toBe(200);
    // Completing a login must not sign out other devices.
    expect((await authRequest("/get-session", undefined, { cookie: confirmed.cookie, method: "GET" })).body.user.id).toBe(user.id);

    const recovery = await signIn(user.email);
    expect((await authRequest("/two-factor/verify-backup-code", { code: setup.body.backupCodes[0] }, { cookie: recovery.cookie })).status).toBe(200);
  });

  it("signs out other devices when an app is added to e-mail codes", async () => {
    const user = await createUser();
    const other = await signIn(user.email);
    // As if both sessions came from a login with an e-mail code.
    await pool.query("UPDATE app_users SET two_factor_enabled = true WHERE id = $1", [user.id]);
    await pool.query("INSERT INTO verification (id, identifier, value, expires_at) VALUES ($1, 'altes-geraet', $1, now() + interval '30 days')", [user.id]);
    const setup = await authRequest("/two-factor/enable", { password: PASSWORD, method: "totp" }, { cookie: user.cookie });
    expect((await authRequest("/get-session", undefined, { cookie: other.cookie, method: "GET" })).body.user.id).toBe(user.id);
    expect((await authRequest("/two-factor/verify-totp", { code: totp(setup.body.totpURI) }, { cookie: setup.cookie })).status).toBe(200);
    expect((await authRequest("/get-session", undefined, { cookie: other.cookie, method: "GET" })).body).toBeNull();
    expect((await authRequest("/get-session", undefined, { cookie: setup.cookie, method: "GET" })).body.user.id).toBe(user.id);
    expect((await pool.query("SELECT 1 FROM verification WHERE identifier = 'altes-geraet' AND value = $1", [user.id])).rowCount).toBe(0);
  });

  it("refuses e-mail codes without mail delivery", async () => {
    const user = await createUser();
    await pool.query("DELETE FROM app_settings WHERE key = 'smtp_host'");
    expect((await authRequest("/two-factor/enable", { password: PASSWORD, method: "otp" }, { cookie: user.cookie })).status).toBe(400);
    await configureSmtp();
    expect((await pool.query("SELECT two_factor_enabled FROM app_users WHERE id = $1", [user.id])).rows[0].two_factor_enabled).toBe(false);
  });

  it("still supports e-mail codes for accounts without an authenticator app and limits requests", async () => {
    const user = await createUser();
    expect((await authRequest("/two-factor/enable", { password: PASSWORD, method: "otp" }, { cookie: user.cookie })).status).toBe(200);
    const login = await signIn(user.email);
    expect(login.body.twoFactorMethods).toEqual(["otp"]);
    mails.length = 0;
    expect((await authRequest("/two-factor/send-otp", {}, { cookie: login.cookie })).status).toBe(200);
    await flush();
    expect(mails[0]).toMatchObject({ to: user.email, options: { secure: false, requireTLS: true } });
    const code = /lautet: (\d{6})/.exec(mails[0].text)![1];
    expect((await authRequest("/two-factor/verify-otp", { code }, { cookie: login.cookie })).status).toBe(200);

    const again = await signIn(user.email);
    for (let request = 0; request < 4; request++) expect((await authRequest("/two-factor/send-otp", {}, { cookie: again.cookie })).status).toBe(200);
    expect((await authRequest("/two-factor/send-otp", {}, { cookie: again.cookie })).status).toBe(429);
  });
});

describe("passkeys", () => {
  it("offers registration of a second passkey and excludes the existing one", async () => {
    const user = await createUser();
    await pool.query("INSERT INTO passkey (id, public_key, user_id, credential_id, device_type) VALUES ($1, 'cHVibGlj', $2, 'Y3JlZGVudGlhbA', 'singleDevice')", [user.id, user.id]);
    expect((await authRequest("/passkey/delete-passkey", { id: user.id }, { cookie: user.cookie })).status).toBe(403);
    expect((await call(confirmPasskey, user, "POST", { currentPassword: PASSWORD })).status).toBe(200);
    const options = await authRequest("/passkey/generate-register-options", undefined, { cookie: user.cookie, method: "GET" });
    expect(options.status).toBe(200);
    expect(options.body.excludeCredentials).toMatchObject([{ id: "Y3JlZGVudGlhbA" }]);
    const login = await authRequest("/passkey/generate-authenticate-options", undefined, { cookie: user.cookie, method: "GET" });
    expect(login.status).toBe(200);
    expect((await authRequest("/passkey/delete-passkey", { id: user.id }, { cookie: user.cookie })).status).toBe(200);
  });
});

describe("registration and password reset", () => {
  it("rejects overlong names", async () => {
    await pool.query("UPDATE app_settings SET value = 'true' WHERE key = 'registration_enabled'");
    const body = { email: "neu@example.test", password: PASSWORD };
    expect((await authRequest("/sign-up/email", { ...body, name: "x".repeat(20_000) })).status).toBe(400);
    expect((await authRequest("/sign-up/email", { ...body, name: "Neue Person" })).status).toBe(200);
    await pool.query("UPDATE app_settings SET value = 'false' WHERE key = 'registration_enabled'");
  });

  it("confirms an address without signing in and replaces a lost link", async () => {
    await pool.query("UPDATE app_settings SET value = 'true' WHERE key = 'registration_enabled'");
    const email = "bestaetigung@example.test";
    const open = async (link: string) => {
      const response = await auth.handler(new Request(link));
      return { target: response.headers.get("location"), cookies: response.headers.getSetCookie().filter((cookie) => cookie.includes("session_token")) };
    };
    const linkIn = (text: string) => /https?:\/\/\S+verify-email\S+/.exec(text)![0];
    mails.length = 0;
    expect((await authRequest("/sign-up/email", { email, password: PASSWORD, name: "Neue Person" })).status).toBe(200);
    await flush();
    expect((await signIn(email)).status).toBe(403);
    await flush();
    expect(mails.map((mail) => mail.to)).toEqual([email, email]);

    const link = linkIn(mails[1].text);
    expect((await open(link.replace(/token=[^&]+/, "token=ungueltig"))).target).toMatch(/^\/email-confirmed\?error=/);
    expect(await open(link)).toEqual({ target: "/email-confirmed", cookies: [] });
    expect((await signIn(email)).status).toBe(200);
    await pool.query("UPDATE app_settings SET value = 'false' WHERE key = 'registration_enabled'");
  });

  it("does not let anybody flood a mailbox", async () => {
    const user = await createUser();
    mails.length = 0;
    for (let request = 0; request < 8; request++) {
      expect((await authRequest("/request-password-reset", { email: user.email, redirectTo: "/reset-password" })).status).toBe(200);
      await authRequest("/two-factor/send-otp", {}, { cookie: user.cookie });
    }
    await flush();
    expect(mails.filter(({ text }) => text.includes("Passwort zurücksetzen") || text.includes("neues Passwort"))).toHaveLength(5);
    expect(mails).toHaveLength(10);
  });

  it("answers identically for known and unknown accounts and still sends the mail", async () => {
    const user = await createUser();
    mails.length = 0;
    const known = await authRequest("/request-password-reset", { email: user.email, redirectTo: "/reset-password" });
    const unknown = await authRequest("/request-password-reset", { email: "unbekannt@example.test", redirectTo: "/reset-password" });
    expect(known).toMatchObject({ status: unknown.status, body: unknown.body });
    await flush();
    expect(mails.map((mail) => mail.to)).toEqual([user.email]);
  });
});

describe("push messages", () => {
  const devices = async (user: TestUser) => (await pool.query("SELECT endpoint FROM push_subscriptions WHERE user_id = $1 ORDER BY endpoint", [user.id])).rows.map((row) => row.endpoint.slice(-1)).join("");
  const add = async (user: TestUser, name: string, cookie = user.cookie) =>
    expect((await call(pushRoute.POST, { ...user, cookie }, "POST", { endpoint: "https://push.example.com/" + user.id + name, p256dh: "p".repeat(87), auth: "a".repeat(22) })).status).toBe(201);
  const login = async (user: TestUser) => (await signIn(user.email)).cookie;
  const sessionOf = async (user: TestUser, name: string) => (await pool.query("SELECT session_id FROM push_subscriptions WHERE endpoint = $1", ["https://push.example.com/" + user.id + name])).rows[0].session_id;

  it("end on a device that is signed out, and on those whose sign-in is unknown", async () => {
    const user = await createUser();
    const other = await login(user);
    for (const [name, cookie] of [["a", user.cookie], ["b", other], ["c", await login(user)], ["d", user.cookie]] as const) await add(user, name, cookie);
    await pool.query("UPDATE push_subscriptions SET session_id = NULL WHERE endpoint LIKE $1", ["%" + user.id + "d"]);
    expect((await call(sessions.DELETE, user, "DELETE", { id: await sessionOf(user, "b") })).status).toBe(200);
    expect(await devices(user)).toBe("ac");
    expect((await call(sessions.DELETE, user, "DELETE", { id: "unknown" })).status).toBe(404);
    expect((await call(sessions.DELETE, user, "DELETE", { allOthers: true })).status).toBe(200);
    expect(await devices(user)).toBe("a");
  });

  it("stay on a device that has signed in again and opened the app", async () => {
    const user = await createUser();
    await add(user, "a");
    await pool.query("DELETE FROM session WHERE user_id = $1", [user.id]);
    const again = { ...user, cookie: await login(user) };
    expect((await call(pushRoute.PATCH, again, "PATCH", { endpoint: "https://push.example.com/" + user.id + "a" })).status).toBe(200);
    expect((await call(sessions.DELETE, again, "DELETE", { allOthers: true })).status).toBe(200);
    expect(await devices(user)).toBe("a");
  });

  it("stay only on the own device after a new password or a second factor", async () => {
    const user = await createUser();
    await add(user, "a");
    await add(user, "b", await login(user));
    const changed = await authRequest("/change-password", { currentPassword: PASSWORD, newPassword: PASSWORD + "-neu", revokeOtherSessions: true }, { cookie: user.cookie });
    expect(changed.status).toBe(200);
    expect(await devices(user)).toBe("a");

    const second = { ...user, cookie: (await signIn(user.email, PASSWORD + "-neu")).cookie };
    await add(user, "c", second.cookie);
    const setup = await authRequest("/two-factor/enable", { password: PASSWORD + "-neu", method: "totp" }, { cookie: changed.cookie });
    expect((await authRequest("/two-factor/verify-totp", { code: totp(setup.body.totpURI) }, { cookie: setup.cookie })).status).toBe(200);
    expect(await devices(user)).toBe("a");
  });

  it("end when signing out", async () => {
    const user = await createUser();
    await add(user, "a");
    await add(user, "b", await login(user));
    expect((await authRequest("/sign-out", {}, { cookie: user.cookie })).status).toBe(200);
    expect(await devices(user)).toBe("b");
  });

  it("end everywhere when an administrator signs the account out", async () => {
    const user = await createUser();
    await add(user, "a");
    expect((await call(changeUser, await createUser({ role: "admin" }), "POST", { userId: user.id, action: "sign_out", currentPassword: PASSWORD })).status).toBe(200);
    expect(await devices(user)).toBe("");
  });
});
