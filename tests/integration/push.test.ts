import { createECDH, randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as notifications from "@/app/api/v1/notifications/route";
import * as pushRoute from "@/app/api/v1/notifications/push/route";
import * as ntfyRoute from "@/app/api/v1/notifications/ntfy/route";
import * as messages from "@/app/api/v1/admin/messages/route";
import { POST as testNtfy } from "@/app/api/v1/notifications/ntfy/test/route";
import { POST as testPush } from "@/app/api/v1/notifications/push/test/route";
import * as exportRoute from "@/app/api/v1/privacy/export/route";
import { deliverNotifications, planNotifications, runNotifications } from "@/server/notification-worker";
import { enqueueNotification } from "@/server/notifications";
import { endPushOfSessions, getVapidKeys, sendPush, type PushMessage, type PushSubscriptionData } from "@/server/push";
import { withUserTransaction } from "@/server/api";
import { call, configureSmtp, createUser, day, mails, PASSWORD, pool, type TestUser } from "./helpers";

// The library that the sender uses as well; here it plays the part of the browser.
const ece = createRequire(import.meta.url)("http_ece") as { decrypt(data: Buffer, options: Record<string, unknown>): Buffer };

const settings = { missingDay: false, openInterval: false, openIntervalMinutes: 600, balance: false, balanceAboveMinutes: 1200, balanceBelowMinutes: -600, dayClosed: true, email: false };
function device() {
  const keys = createECDH("prime256v1");
  const auth = randomBytes(16);
  return { keys, auth, data: { endpoint: "https://push.example.com/" + randomUUID(), p256dh: keys.generateKeys().toString("base64url"), auth: auth.toString("base64url") } };
}
const add = async (user: TestUser, data: PushSubscriptionData) => expect((await call(pushRoute.POST, user, "POST", data)).status).toBe(201);
const endpoints = async (user: TestUser) => (await call(notifications.GET, user, "GET")).body.pushEndpoints;
const enqueue = (user: TestUser, date = day(-1)) => withUserTransaction(user.id, (client) => enqueueNotification(client, user.id, "day_closed", date));
const rows = async (user: TestUser) => (await pool.query("SELECT status, attempts, last_error, subscription_id IS NOT NULL AS push FROM notification_outbox WHERE user_id = $1 ORDER BY push, status", [user.id])).rows;
/** Collects what would be sent. */
function recorder(status: (endpoint: string) => number = () => 201) {
  const sent: Array<{ endpoint: string; message: PushMessage }> = [];
  const push = vi.fn(async (target: PushSubscriptionData, message: PushMessage) => sendPush(target, message, async (endpoint) => {
    const code = status(endpoint);
    if (code < 300) sent.push({ endpoint, message });
    return code;
  }));
  return { sent, push };
}

let user: TestUser;
beforeEach(async () => {
  await pool.query("DELETE FROM notification_settings");
  await pool.query("DELETE FROM notification_outbox");
  await pool.query("DELETE FROM admin_messages");
  await pool.query("DELETE FROM push_subscriptions");
  await pool.query("DELETE FROM app_settings WHERE key LIKE 'smtp_%'");
  mails.length = 0;
  user = await createUser();
  expect((await call(notifications.PATCH, user, "PATCH", settings)).status).toBe(200);
});

describe("devices", () => {
  it("are validated and belong to one account", async () => {
    const { data } = device();
    expect((await call(pushRoute.POST, null, "POST", data)).status).toBe(401);
    for (const wrong of [{ endpoint: "https://127.0.0.1/x" }, { endpoint: "https://db/x" }, { endpoint: "http://push.example.com/x" }, { endpoint: "https://push.example.com:5432/x" }, { p256dh: "short" }, { auth: "a b" }]) {
      expect((await call(pushRoute.POST, user, "POST", { ...data, ...wrong })).status).toBe(400);
    }
    await add(user, data);
    await add(user, data);
    expect(await endpoints(user)).toEqual([data.endpoint]);

    const other = await createUser();
    expect(await endpoints(other)).toEqual([]);
    expect((await call(testPush, other, "POST", { endpoint: data.endpoint })).status).toBe(404);
    expect((await call(pushRoute.DELETE, other, "DELETE", { endpoint: data.endpoint })).status).toBe(200);
    expect((await call(pushRoute.DELETE, other, "DELETE", {})).status).toBe(200);
    expect(await endpoints(user)).toEqual([data.endpoint]);

    const exported = (await call(exportRoute.GET, user, "GET")).body;
    expect(exported.pushDevices).toHaveLength(1);
    expect(JSON.stringify(exported)).not.toContain(data.endpoint);
  });

  it("move to the next account of the same browser without waiting messages", async () => {
    const { data } = device();
    await add(user, data);
    await enqueue(user);
    const next = await createUser();
    await add(next, data);
    expect(await endpoints(user)).toEqual([]);
    expect(await endpoints(next)).toEqual([data.endpoint]);
    expect(await rows(user)).toEqual([]);
  });

  it("are limited to the ten newest", async () => {
    const all = Array.from({ length: 12 }, () => device().data);
    for (const data of all) await add(user, data);
    expect(await endpoints(user)).toEqual(all.slice(2).map((data) => data.endpoint));
  });
});

describe("sending", () => {
  it("encrypts for the device and signs with the same installation key", async () => {
    const { keys, auth, data } = device();
    const [first, second] = await Promise.all([getVapidKeys(), getVapidKeys()]);
    expect(second).toEqual(first);
    expect((await pool.query("SELECT value FROM app_settings WHERE key = 'vapid_keys'")).rows[0].value).not.toContain(first.publicKey);
    const message = { title: "Titel", body: "Überblick", tag: "1" };
    const post = vi.fn(async (...args: [string, Record<string, string | number>, Buffer, number]) => { void args; return 201; });
    expect(await sendPush(data, message, post)).toBe(true);
    const [endpoint, headers, body] = post.mock.calls[0];
    expect(endpoint).toBe(data.endpoint);
    expect(headers["Content-Encoding"]).toBe("aes128gcm");
    expect(headers.Authorization).toContain(first.publicKey);
    expect(body.toString("latin1")).not.toContain("Titel");
    expect(JSON.parse(ece.decrypt(body, { version: "aes128gcm", privateKey: keys, authSecret: auth.toString("base64url") }).toString())).toEqual(message);
  });

  it("works without a mail server, once per device and event", async () => {
    const devices = [device().data, device().data];
    for (const data of devices) await add(user, data);
    await enqueue(user);
    const { sent, push } = recorder();
    await deliverNotifications(undefined, push);
    expect(sent.map((item) => item.endpoint).sort()).toEqual(devices.map((data) => data.endpoint).sort());
    expect(sent[0].message.title).toBe("Arbeitstag abgeschlossen");
    // Neither a repeated check nor a device added later brings the event up again.
    await add(user, device().data);
    expect(await enqueue(user)).toBe(false);
    await deliverNotifications(undefined, push);
    expect(sent).toHaveLength(2);
  });

  it("goes out next to the e-mail, and each can be turned off", async () => {
    await configureSmtp();
    vi.stubEnv("SMTP_PASSWORD", "test");
    await add(user, device().data);
    expect((await call(notifications.PATCH, user, "PATCH", { ...settings, email: true })).status).toBe(200);
    await enqueue(user);
    const { sent, push } = recorder();
    await deliverNotifications(undefined, push);
    expect([sent.length, mails.length]).toEqual([1, 1]);
    await enqueue(user, day(0));
    expect((await call(notifications.PATCH, user, "PATCH", settings)).status).toBe(200);
    await deliverNotifications(undefined, push);
    expect([sent.length, mails.length]).toEqual([2, 1]);
  });

  it("retries a failure only for the device concerned and removes a device that is gone", async () => {
    const [good, broken, gone] = [device().data, device().data, device().data];
    for (const data of [good, broken, gone]) await add(user, data);
    await enqueue(user);
    const output = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { sent, push } = recorder((endpoint) => endpoint === good.endpoint ? 201 : endpoint === gone.endpoint ? 410 : 503);
      await deliverNotifications(undefined, push);
      expect(sent).toHaveLength(1);
      expect(await rows(user)).toEqual([{ status: "pending", attempts: 1, last_error: "PUSH 503", push: true }, { status: "sent", attempts: 1, last_error: null, push: true }]);
      expect(await endpoints(user)).toEqual([good.endpoint, broken.endpoint]);
      expect(JSON.stringify(output.mock.calls)).not.toContain("push.example.com");
    } finally { output.mockRestore(); }
  });

  it("does not let the silent devices of one account hold up everybody else", async () => {
    const silent = Array.from({ length: 5 }, () => device().data);
    for (const data of silent) await add(user, data);
    await enqueue(user);
    const other = await createUser();
    await call(notifications.PATCH, other, "PATCH", settings);
    const { data } = device();
    await add(other, data);
    await enqueue(other);
    const output = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { sent, push } = recorder((endpoint) => endpoint === data.endpoint ? 201 : 503);
      await deliverNotifications(undefined, push);
      expect(sent.map((item) => item.endpoint)).toEqual([data.endpoint]);
      expect((await rows(user)).map((row) => row.attempts).sort()).toEqual([0, 0, 0, 1, 1]);
      // The others get their turn in the next runs.
      await deliverNotifications(undefined, push);
      await deliverNotifications(undefined, push);
      expect((await rows(user)).map((row) => row.attempts)).toEqual([1, 1, 1, 1, 1]);
    } finally { output.mockRestore(); }
  });

  it("plans reminders for push without a mail server, but no mails", async () => {
    expect((await call(notifications.PATCH, user, "PATCH", { ...settings, email: true, missingDay: true })).status).toBe(200);
    await pool.query("UPDATE notification_settings SET missing_day_since = $2 WHERE user_id = $1", [user.id, day(-2)]);
    const noon = new Date(day(0) + "T12:00:00Z");
    await planNotifications(noon, false);
    expect(await rows(user)).toEqual([]);
    await add(user, device().data);
    // A device is not told about days from before it was added.
    await pool.query("UPDATE push_subscriptions SET created_at = $2 WHERE user_id = $1", [user.id, noon]);
    await planNotifications(noon, false);
    expect(await rows(user)).toEqual([]);
    await pool.query("UPDATE push_subscriptions SET created_at = now() - interval '5 days' WHERE user_id = $1", [user.id]);
    await planNotifications(noon, false);
    const planned = await rows(user);
    expect(planned).toHaveLength(2);
    expect(planned.every((row) => row.push)).toBe(true);
    await call(pushRoute.DELETE, user, "DELETE", {});
    await runNotifications();
    expect(await rows(user)).toEqual([]);
  });
});

describe("ntfy", () => {
  const target = { server: "https://ntfy.example.com/", topic: "zeitlotse-test_1", token: "tk_geheim", currentPassword: PASSWORD };
  const save = (who: TestUser | null, value: object = {}) => call(ntfyRoute.POST, who, "POST", { ...target, ...value });
  const shown = async (who: TestUser) => (await call(notifications.GET, who, "GET")).body.ntfy;

  it("needs the password and a public server, and never shows the token", async () => {
    expect((await save(null)).status).toBe(401);
    expect((await save(user, { currentPassword: "falsch" })).status).toBe(403);
    for (const wrong of [{ server: "http://ntfy.example.com" }, { server: "https://127.0.0.1" }, { server: "https://db" }, { server: "https://ntfy.example.com:8443" }, { server: "https://ntfy.example.com/pfad" }, { server: "https://a:b@ntfy.example.com" }, { topic: "a/b" }, { topic: "" }, { topic: "x".repeat(65) }, { token: "a\r\nb" }]) {
      expect([wrong, (await save(user, wrong)).status]).toEqual([wrong, 400]);
    }
    expect(await shown(user)).toBeNull();
    expect((await save(user)).status).toBe(201);
    expect(await shown(user)).toEqual({ server: "https://ntfy.example.com", topic: target.topic });
    expect(await endpoints(user)).toEqual([]);

    const stored = JSON.stringify((await pool.query("SELECT * FROM push_subscriptions WHERE user_id = $1", [user.id])).rows);
    const events = JSON.stringify((await pool.query("SELECT * FROM audit_events WHERE user_id = $1", [user.id])).rows);
    const exported = (await call(exportRoute.GET, user, "GET")).body;
    expect(exported.pushDevices).toMatchObject([{ kind: "ntfy" }]);
    for (const text of [stored, events, JSON.stringify(exported)]) for (const secret of [target.topic, target.token]) expect(text).not.toContain(secret);
  });

  it("belongs to one account, even if another uses the same topic", async () => {
    const other = await createUser();
    await save(user);
    expect(await shown(other)).toBeNull();
    expect((await call(testNtfy, other, "POST", {})).status).toBe(404);
    expect((await save(other)).status).toBe(201);
    expect((await call(ntfyRoute.DELETE, other, "DELETE", {})).status).toBe(200);
    expect([await shown(other), (await shown(user)).topic]).toEqual([null, target.topic]);
  });

  it("draws a new topic without a password, keeps the token and reports nothing twice", async () => {
    expect((await call(ntfyRoute.PATCH, user, "PATCH", {})).status).toBe(404);
    await save(user);
    await enqueue(user);
    const { body } = await call(ntfyRoute.PATCH, user, "PATCH", { topic: "vorgegeben" });
    expect(body.ntfy).toEqual({ server: "https://ntfy.example.com", topic: expect.stringMatching(/^zeitlotse-[\w-]{24}$/) });
    expect(await shown(user)).toEqual(body.ntfy);
    expect(await enqueue(user)).toBe(false);
    const posts: Array<[Record<string, string | number>, Buffer]> = [];
    await deliverNotifications(undefined, (to, message) => sendPush(to, message, async (_, headers, sent) => { posts.push([headers, sent]); return 200; }));
    expect(posts.map(([headers, sent]) => [headers.Authorization, JSON.parse(sent.toString()).topic])).toEqual([["Bearer tk_geheim", body.ntfy.topic]]);
  });

  it("gets each event once as JSON, next to the devices", async () => {
    const { data } = device();
    await add(user, data);
    await save(user);
    await enqueue(user);
    const posts: Array<[string, Record<string, string | number>, Buffer]> = [];
    const push: typeof sendPush = (to, message) => sendPush(to, message, async (address, headers, body) => { posts.push([address, headers, body]); return 200; });
    vi.stubEnv("BETTER_AUTH_URL", "https://zeit.example.com");
    try {
      await deliverNotifications(undefined, push);
      expect(await enqueue(user)).toBe(false);
      await deliverNotifications(undefined, push);
    } finally { vi.unstubAllEnvs(); }
    expect(posts.map(([address]) => address).sort()).toEqual(["https://ntfy.example.com/", data.endpoint].sort());
    const [, headers, body] = posts.find(([address]) => address.startsWith("https://ntfy."))!;
    expect(headers.Authorization).toBe("Bearer tk_geheim");
    expect(JSON.parse(body.toString())).toEqual({ topic: target.topic, title: "Arbeitstag abgeschlossen", message: expect.stringContaining("abgeschlossen"), tags: ["white_check_mark"], priority: 2,
      click: "https://zeit.example.com", icon: "https://zeit.example.com/icon-192.png", actions: [{ action: "view", label: "Zeitlotse öffnen", url: "https://zeit.example.com", clear: true }] });
  });

  it("retries after a refusal and is kept when devices are removed", async () => {
    await save(user);
    await enqueue(user);
    const output = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await deliverNotifications(undefined, (to, message) => sendPush(to, message, async () => 404));
      expect(await rows(user)).toEqual([{ status: "pending", attempts: 1, last_error: "NTFY 404", push: true }]);
      expect(JSON.stringify(output.mock.calls)).not.toContain(target.topic);
    } finally { output.mockRestore(); }
    for (let count = 0; count < 11; count++) await add(user, device().data);
    await call(pushRoute.DELETE, user, "DELETE", {});
    await endPushOfSessions(pool, user.id, {});
    expect((await shown(user)).topic).toBe(target.topic);
    await call(ntfyRoute.DELETE, user, "DELETE", {});
    expect(await rows(user)).toEqual([]);
  });
});

describe("messages from the administration", () => {
  const send = (admin: TestUser | null, value: Record<string, unknown>) => call(messages.POST, admin, "POST", { id: randomUUID(), title: "Wartung", body: "Heute ab 18 Uhr.\r\nBitte vorher ausstempeln.", channels: ["push"], userIds: null, ...value });
  const list = async (admin: TestUser) => (await call(messages.GET, admin, "GET")).body;

  it("go out on the chosen ways only, whatever reminders are turned on", async () => {
    await pool.query("DELETE FROM app_users");
    const admin = await createUser({ role: "admin" });
    const [reader, plain, locked] = [await createUser(), await createUser(), await createUser()];
    await pool.query("UPDATE app_users SET locked_at = now() WHERE id = $1", [locked.id]);
    const phone = device().data;
    await add(reader, phone);
    expect((await call(ntfyRoute.POST, reader, "POST", { server: "https://ntfy.example.com", topic: "mein-thema", currentPassword: PASSWORD })).status).toBe(201);
    const { sent, push } = recorder();

    for (const wrong of [{ channels: [] }, { channels: ["sms"] }, { title: "" }, { title: "a\nBcc: x@example.test" }, { body: " \n" }, { body: "x".repeat(1001) }, { userIds: [] }]) expect((await send(admin, wrong)).status).toBe(400);
    expect((await send(null, {})).status).toBe(403);
    expect((await send(reader, {})).status).toBe(403);
    expect((await call(messages.GET, reader, "GET")).status).toBe(403);
    // No mail server yet, and nobody to reach.
    expect((await send(admin, { channels: ["push", "email"] })).status).toBe(409);
    expect((await send(admin, { userIds: [plain.id] })).status).toBe(409);
    expect(await list(admin)).toEqual({ mailReady: false, messages: [] });

    // The same message twice, e.g. after a lost answer, and a second one on the same day.
    const id = randomUUID();
    expect((await send(admin, { id })).body.messages).toMatchObject([{ id, title: "Wartung", recipients: 1, waiting: 1, sent: 0 }]);
    expect((await send(admin, { id })).status).toBe(200);
    expect((await send(admin, { title: "Zweite" })).status).toBe(200);
    await deliverNotifications(undefined, push);
    expect(sent.map(({ endpoint }) => endpoint)).toEqual([phone.endpoint, phone.endpoint]);
    expect(sent.map(({ message }) => message)).toContainEqual(expect.objectContaining({ title: "Wartung", body: "Heute ab 18 Uhr.\nBitte vorher ausstempeln." }));

    vi.stubEnv("SMTP_PASSWORD", "test");
    await configureSmtp();
    sent.length = 0;
    expect((await send(admin, { channels: ["email", "ntfy"], userIds: [reader.id, plain.id, locked.id] })).status).toBe(200);
    await deliverNotifications(undefined, push);
    expect(sent.map(({ endpoint }) => endpoint)).toEqual(["https://ntfy.example.com/"]);
    expect(mails.map((mail) => mail.to).sort()).toEqual([reader.email, plain.email].sort());
    expect(mails[0].text).toContain("Bitte vorher ausstempeln.");
    expect(await list(admin)).toMatchObject({ mailReady: true, messages: [{ recipients: 2, sent: 3, waiting: 0, failed: 0 }, {}, {}] });
    expect(JSON.stringify(await list(admin))).not.toContain(reader.email);

    expect((await call(exportRoute.GET, plain, "GET")).body.notifications).toMatchObject([{ event: "admin_message", title: "Wartung", status: "sent" }]);
    expect((await pool.query("SELECT details FROM audit_events WHERE user_id = $1 AND action = 'admin.message_sent' ORDER BY created_at DESC LIMIT 1", [admin.id])).rows[0].details).toMatchObject({ recipients: 2, everyone: false });
    // Old messages disappear together with their entries.
    await pool.query("UPDATE admin_messages SET created_at = now() - interval '91 days'");
    await runNotifications();
    expect((await pool.query("SELECT count(*)::int AS n FROM notification_outbox")).rows[0].n).toBe(0);
  });

  it("are not sent to an account locked in the meantime", async () => {
    const admin = await createUser({ role: "admin" });
    await add(user, device().data);
    expect((await send(admin, { userIds: [user.id] })).status).toBe(200);
    await pool.query("UPDATE app_users SET locked_at = now() WHERE id = $1", [user.id]);
    const { sent, push } = recorder();
    await deliverNotifications(undefined, push);
    expect(sent).toEqual([]);
    expect((await list(admin)).messages[0]).toMatchObject({ sent: 0, failed: 1 });
  });
});
