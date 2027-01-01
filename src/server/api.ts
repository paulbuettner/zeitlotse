import { NextResponse } from "next/server";
import { headers } from "next/headers";
import type { PoolClient } from "pg";
import type { z } from "zod";
import { auth, pool } from "@/lib/auth";
import { AttemptLimiter } from "@/server/attempt-limiter";
import { getEmployerStatus, isManaged } from "@/server/employer";
import { isOtherAccount, OTHER_ACCOUNT } from "@/lib/page-account";
import { recordServerDiagnostic } from "@/server/diagnostics";
import { readJson } from "@/server/request-body";
import { isTrustedRequestOrigin } from "@/server/security";

export const NO_STORE = { "Cache-Control": "no-store, private" };

/** An expected failure with a message for the user. Everything else is logged and answered with 500. */
export class ApiError extends Error {
  constructor(message: string, readonly status = 409) {
    super(message);
    this.name = "ApiError";
  }
}

export function serverError(userId: string, request: Request, error: unknown, message: string) {
  const requestId = recordServerDiagnostic(userId, request, error);
  return NextResponse.json({ error: message, requestId }, { status: 500, headers: { ...NO_STORE, "X-Request-ID": requestId } });
}

export async function withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch((rollbackError: Error) => { broken = rollbackError; });
    throw error;
  } finally {
    client.release(broken);
  }
}

/** Runs the work in one transaction that holds the user row, so writes of one account never interleave. */
export function withUserTransaction<T>(userId: string, work: (client: PoolClient) => Promise<T>): Promise<T> {
  return withTransaction(async (client) => {
    // Always the first lock: a single order for all routes rules out deadlocks.
    // NO KEY: entries that only refer to this account, e.g. as the acting administrator, need not wait for it.
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR NO KEY UPDATE", [userId]);
    return work(client);
  });
}

// One report uses up to five of the pool's ten connections at once.
const MAX_PARALLEL = 2;
const MAX_WAITING = 30;
type Turn = { running: number; waiting: Array<() => void> };
// Global, because every route may be bundled with its own copy of this module.
const turns = ((globalThis as { __zeitlotseTurns?: Map<string, Turn> }).__zeitlotseTurns ??= new Map());

/** Lets a few requests of one account run at a time; the others wait before they take a database connection. */
export async function takeTurn<T>(userId: string, work: () => Promise<T>): Promise<T> {
  const turn = turns.get(userId) ?? { running: 0, waiting: [] };
  turns.set(userId, turn);
  if (turn.running >= MAX_PARALLEL) {
    if (turn.waiting.length >= MAX_WAITING) throw new ApiError("Zu viele gleichzeitige Anfragen. Bitte warte einen Moment.", 429);
    // The finishing request hands its place over, so the count stays the same.
    await new Promise<void>((resolve) => turn.waiting.push(resolve));
  } else turn.running += 1;
  try { return await work(); }
  finally {
    const next = turn.waiting.shift();
    if (next) next();
    else if (--turn.running === 0) turns.delete(userId);
  }
}

// Far more than anyone enters by hand or a phone sends after a week offline, but a script cannot fill the disk.
// Global for the same reason as above.
const writes = ((globalThis as { __zeitlotseWrites?: AttemptLimiter }).__zeitlotseWrites ??= new AttemptLimiter(600, 15 * 60_000));

type WriteOptions<S> = {
  schema: S; invalid: string; failed: string; maxBytes?: number;
  /** Released for employees in employer mode, for all values or some. Without it they are refused. */
  employees?: true | ((value: unknown) => boolean);
};
/** Set when an administrator works in an assigned account; nothing before this day may be shown or changed. */
export type EmployerView = { from: string };
type WriteResult = { body: unknown; status?: number };

const MANAGED = "Dein Arbeitgeber verwaltet deine Arbeitszeiten. Änderungen nimmt er vor.";
const managedAccount = () => NextResponse.json({ error: MANAGED }, { status: 403, headers: NO_STORE });

const otherAccount = () => NextResponse.json({ error: OTHER_ACCOUNT }, { status: 403, headers: NO_STORE });

/** Checks once more inside the transaction: the person may have been assigned since the request arrived. For routes not released for employees. */
export const withOwnTransaction = <T>(userId: string, work: (client: PoolClient) => Promise<T>) => withUserTransaction(userId, async (client) => {
  if ((await getEmployerStatus(userId, client)).managed) throw new ApiError(MANAGED, 403);
  return work(client);
});

/** Origin, session and validation. For work that must not hold a transaction, e.g. calls to other servers. */
export function postRoute<S extends z.ZodType>(options: WriteOptions<S>, handler: (context: { userId: string; sessionId: string; value: z.infer<S> }) => Promise<WriteResult>) {
  return async (request: Request): Promise<Response> => {
    if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
    const sent = await headers();
    const session = await auth.api.getSession({ headers: sent });
    if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
    const userId = session.user.id;
    if (isOtherAccount(sent, userId)) return otherAccount();
    // 429 keeps a waiting offline booking in its queue.
    if (writes.isBlocked(userId)) return NextResponse.json({ error: "Zu viele Änderungen in kurzer Zeit. Versuche es in 15 Minuten erneut." }, { status: 429, headers: NO_STORE });
    writes.record(userId);
    // A route nobody released is refused before it looks at the request.
    if (!options.employees && await isManaged(userId)) return managedAccount();
    const parsed = options.schema.safeParse(await readJson(request, options.maxBytes));
    if (!parsed.success) return NextResponse.json({ error: options.invalid, details: parsed.error.issues.map(({ path, message }) => ({ path, message })) }, { status: 400 });
    if (typeof options.employees === "function" && !options.employees(parsed.data) && await isManaged(userId)) return managedAccount();
    try {
      const { body, status } = await takeTurn(userId, () => handler({ userId, sessionId: session.session.id, value: parsed.data }));
      return NextResponse.json(body, { status: status ?? 200, headers: NO_STORE });
    } catch (error) {
      if (error instanceof ApiError) return NextResponse.json({ error: error.message }, { status: error.status });
      return serverError(userId, request, error, options.failed);
    }
  };
}

type WriteHandler<V> = (context: { client: PoolClient; userId: string; value: V; sessionId?: string; employer?: EmployerView }) => Promise<WriteResult>;
type ReadHandler = (context: { userId: string; query: URLSearchParams; employer?: EmployerView }) => Promise<unknown>;

/** Origin, session, validation, then the handler inside a transaction. */
export function writeRoute<S extends z.ZodType>(options: WriteOptions<S>, handler: WriteHandler<z.infer<S>>) {
  const route = postRoute(options, ({ userId, sessionId, value }) => {
    const released = typeof options.employees === "function" ? options.employees(value) : options.employees;
    return (released ? withUserTransaction : withOwnTransaction)(userId, (client) => handler({ client, userId, value, sessionId }));
  });
  // employerWriteRoute runs the same handler for an assigned account.
  return Object.assign(route, { options: options as WriteOptions<z.ZodType>, handler: handler as WriteHandler<unknown> });
}

/** Session check and error handling for reads. Anything but a Response is sent as JSON. Results are always limited to the returned user id. */
export function readRoute(failed: string, handler: ReadHandler) {
  const route = async (request: Request): Promise<Response> => {
    const sent = await headers();
    const session = await auth.api.getSession({ headers: sent });
    if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
    if (isOtherAccount(sent, session.user.id)) return otherAccount();
    try {
      const body = await takeTurn(session.user.id, () => handler({ userId: session.user.id, query: new URL(request.url).searchParams }));
      if (body instanceof Response) return body;
      return NextResponse.json(body, { headers: NO_STORE });
    } catch (error) {
      if (error instanceof ApiError) return NextResponse.json({ error: error.message }, { status: error.status, headers: NO_STORE });
      return serverError(session.user.id, request, error, failed);
    }
  };
  return Object.assign(route, { failed, handler });
}

/** The employer never sees a private text, so the log has to say when a change of theirs removed one. It must not repeat the text. */
export const lostPrivateText = (employer: EmployerView | undefined, row: { description: string | null; description_private: boolean }) =>
  employer && row.description_private && row.description ? { privateTextRemoved: true } : {};

type AuditEvent = { action: string; entityType: string; entityId?: string | null; reason?: string; details?: Record<string, unknown> };

/** Writes the audit entry in the same transaction as the change itself. */
export async function audit(client: PoolClient, userId: string, event: AuditEvent) {
  await client.query(
    `INSERT INTO audit_events (user_id, actor_user_id, action, entity_type, entity_id, reason, details)
     VALUES ($1, COALESCE(NULLIF(current_setting('zeitlotse.actor', true), '')::uuid, $1), $2, $3, $4, COALESCE(NULLIF(current_setting('zeitlotse.reason', true), ''), $5),
       $6::jsonb || jsonb_strip_nulls(jsonb_build_object('actorName', NULLIF(current_setting('zeitlotse.actor_name', true), ''))))`,
    [userId, event.action, event.entityType, event.entityId ?? null, event.reason ?? null, JSON.stringify(event.details ?? {})],
  );
}
