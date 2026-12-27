const CACHE_NAME = "zeitlotse-shell-v4";
/** Every release brings new files under new names; more than two releases need no longer be kept. */
const MAX_STATIC_FILES = 200;
const OFFLINE_URL = "/offline.html";
const DB_NAME = "zeitlotse-offline";
const STORE_NAME = "pending-clock-actions";
const CLOCK_TIMEOUT_MS = 15_000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll([OFFLINE_URL, "/manifest.webmanifest", "/icon.svg"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(OFFLINE_URL)) || Response.error()),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(storeStatic(request, copy));
        }
        return response;
      })),
    );
  }
});

async function storeStatic(request, response) {
  const cache = await caches.open(CACHE_NAME);
  await cache.put(request, response);
  // The oldest come first.
  const files = (await cache.keys()).filter((key) => new URL(key.url).pathname.startsWith("/_next/static/"));
  await Promise.all(files.slice(0, Math.max(0, files.length - MAX_STATIC_FILES)).map((key) => cache.delete(key)));
}

function openQueueDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: "idempotencyKey" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Offline-Datenbank nicht verfügbar."));
  });
}

async function getPendingActions() {
  const db = await openQueueDatabase();
  const items = await new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || (a.sequence ?? 0) - (b.sequence ?? 0)));
    request.onerror = () => reject(request.error);
  });
  db.close();
  return items;
}

async function writeQueue(change) {
  const db = await openQueueDatabase();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    change(transaction.objectStore(STORE_NAME));
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  db.close();
}

// Null means signed out. Without a proper answer it throws, so that the browser tries again later.
async function getSignedInUserId() {
  const response = await fetch("/api/v1/profile", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal: AbortSignal.timeout(CLOCK_TIMEOUT_MS),
  });
  if (response.status === 401) return null;
  const profile = response.ok ? await response.json() : null;
  if (typeof profile?.id !== "string") throw new Error("Server nicht erreichbar.");
  return profile.id;
}

// Keep the behaviour in line with syncPendingClockActions in src/lib/offline-queue.ts.
async function syncClockQueue() {
  // Never replay a queue item unless it is explicitly bound to this session's user.
  const ownerUserId = await getSignedInUserId();
  if (!ownerUserId) return;

  const actions = (await getPendingActions()).filter((action) => action.ownerUserId === ownerUserId && !action.rejection);
  let synced = 0;
  let rejected = 0;
  let failure = null;
  for (const action of actions) {
    let response;
    try {
      response = await fetch("/api/v1/clock", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: action.action, idempotencyKey: action.idempotencyKey, occurredAt: action.occurredAt, accountId: ownerUserId }),
        signal: AbortSignal.timeout(CLOCK_TIMEOUT_MS),
      });
    } catch (error) {
      failure = error;
      break;
    }
    // Only the app itself may settle a booking; a captive portal or proxy never answers with this JSON.
    const body = await response.json().catch(() => null);
    if (response.ok && body?.success === true) {
      await writeQueue((store) => store.delete(action.idempotencyKey));
      synced += 1;
    } else if (response.status >= 400 && response.status < 500 && ![401, 403, 408, 429].includes(response.status) && typeof body?.error === "string") {
      await writeQueue((store) => store.put({ ...action, rejection: body.error }));
      rejected += 1;
    } else {
      if (response.ok || response.status >= 500) failure = new Error("Server nicht erreichbar.");
      break;
    }
  }
  if (synced + rejected > 0) {
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) client.postMessage({ type: "ZEITLOTSE_SYNC_COMPLETE", synced, rejected });
  }
  // A failed sync event makes the browser try again later.
  if (failure) throw failure;
}

self.addEventListener("push", (event) => {
  let message = {};
  try { message = event.data.json(); } catch { /* Browsers require a visible message for every push. */ }
  event.waitUntil(self.registration.showNotification(message.title || "Zeitlotse", { body: message.body || "Es gibt etwas Neues.", tag: message.tag, icon: "/icon-192.png" }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (open) await open.focus(); else await self.clients.openWindow("/");
  })());
});

self.addEventListener("sync", (event) => {
  if (event.tag === "zeitlotse-clock-sync") event.waitUntil(self.navigator.locks ? self.navigator.locks.request("zeitlotse-clock-sync", syncClockQueue) : syncClockQueue());
});
