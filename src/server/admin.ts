import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { PoolClient } from "pg";
import { auth, pool } from "@/lib/auth";
import { ApiError } from "@/server/api";

/** One change at a time, so that two administrators cannot remove each other and leave none. */
export const lockAdminChanges = (client: PoolClient) => client.query("SELECT pg_advisory_xact_lock(hashtext('zeitlotse.admin_users'))");

/** Inside the transaction of a change: the rights may have been withdrawn since the request arrived. */
export async function assertAdmin(client: PoolClient, userId: string) {
  await lockAdminChanges(client);
  if (!(await client.query("SELECT 1 FROM app_users WHERE id = $1 AND role = 'admin' AND locked_at IS NULL", [userId])).rowCount) throw new ApiError("Admin-Berechtigung erforderlich.", 403);
}

export async function requireAdmin() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const result = await pool.query("SELECT role FROM app_users WHERE id = $1", [session.user.id]);
  if (result.rows[0]?.role !== "admin") redirect("/");
  return { session, userId: session.user.id };
}

export async function isAdmin(userId: string): Promise<boolean> {
  const result = await pool.query("SELECT role = 'admin' AS is_admin FROM app_users WHERE id = $1", [userId]);
  return Boolean(result.rows[0]?.is_admin);
}
