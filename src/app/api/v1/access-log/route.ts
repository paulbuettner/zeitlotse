import { accountCode } from "@/lib/account-code";
import { pool } from "@/lib/auth";
import { readRoute } from "@/server/api";

export const runtime = "nodejs";

/** What others looked at or changed in the own account. The same view on one day is counted, not repeated. Names can be changed, the account code cannot. */
export const GET = readRoute("Zugriffe konnten nicht geladen werden.", async ({ userId }) =>
  (await pool.query(
    `SELECT action, area, actor, actor_user_id, day, "from", "to", year, reason, count, at FROM (
       SELECT action, entity_type AS area, actor, actor_user_id, day, "from", "to", year, reason, count(*)::int AS count, max(created_at) AS at,
         -- Each with its own limit, so that many views cannot push a change out of the list.
         row_number() OVER (PARTITION BY action = 'employer.viewed' ORDER BY max(created_at) DESC) AS position
       FROM (
         SELECT a.action, a.entity_type, a.reason, a.created_at, a.actor_user_id, a.details->>'actorName' AS actor, (a.created_at AT TIME ZONE u.timezone)::date AS viewed_on,
           COALESCE(a.details->>'localDate', ((a.details->>'startsAt')::timestamptz AT TIME ZONE u.timezone)::date::text) AS day, a.details->>'year' AS year,
           COALESCE(a.details->>'from', a.details->>'startsOn', a.details->>'validFrom') AS "from", COALESCE(a.details->>'to', a.details->>'endsOn') AS "to",
           -- A change is always listed on its own.
           CASE WHEN a.action = 'employer.viewed' THEN NULL ELSE a.id END AS single
         FROM audit_events a JOIN app_users u ON u.id = a.user_id
         WHERE a.user_id = $1 AND a.details ? 'actorName' AND a.action NOT LIKE 'admin.%'
       ) events
       GROUP BY action, entity_type, actor, actor_user_id, day, "from", "to", year, reason, viewed_on, single
     ) listed WHERE position <= 300 ORDER BY at DESC`,
    [userId],
  )).rows.map(({ actor_user_id: actorId, ...row }) => ({ ...row, actorCode: actorId && accountCode(actorId) })));
