import type { PoolClient } from "pg";
import { MISSING_DAY_HOUR } from "@/domain/notification/rules";
import { hasCloseEvidence, isClosableDate, isFreeDay } from "@/domain/workday/guards";
import { addDays } from "@/domain/time/calendar";
import { pool } from "@/lib/db-pool";
import { ApiError, audit, withUserTransaction } from "@/server/api";
import { enqueueNotification } from "@/server/notifications";
import { calculateDays, ensureWorkday } from "@/server/workdays";

/** Fixes the figures of a day and books its balance on the flexitime account. */
export async function closeWorkday(client: PoolClient, userId: string, localDate: string, automatic = false) {
  const today = (await client.query("SELECT (now() AT TIME ZONE timezone)::date AS today FROM app_users WHERE id = $1", [userId])).rows[0].today as string;
  if (!isClosableDate(localDate, today)) throw new ApiError("Ein zukünftiger Arbeitstag kann noch nicht abgeschlossen werden.", 400);

  const day = await ensureWorkday(client, userId, localDate);
  if (day.status === "closed" && !automatic && (await finalizeWorkdays(client, userId, localDate, localDate)).length) {
    // The figures are already booked, the person only confirms them.
    const closed = (await client.query('SELECT target_minutes AS "targetMinutes", actual_minutes AS "actualMinutes", balance_minutes AS "balanceMinutes" FROM workdays WHERE id = $1', [day.id])).rows[0] as { targetMinutes: number; actualMinutes: number; balanceMinutes: number };
    return { localDate, ...closed };
  }
  if (day.status === "closed") throw new ApiError("Dieser Arbeitstag wurde bereits abgeschlossen.");
  // Target and credits are taken now, not from the day's creation: schedules may have changed since.
  const [figures] = await calculateDays(client, userId, localDate, localDate);
  if (figures.hasOpenEntry) throw new ApiError("Es gibt noch eine offene Arbeits- oder Pausenbuchung.");
  if (figures.targetMinutes === null) throw new ApiError("Für diesen Tag gilt kein Arbeitszeitmodell, deshalb ist die Sollzeit unbekannt. Lege in den Einstellungen ein Modell für diesen Zeitraum an.");
  if (!hasCloseEvidence(localDate, today, figures.hasWork || figures.hasCredit, figures.targetMinutes)) {
    throw new ApiError("Für heute gibt es noch keine abgeschlossene Arbeitszeit oder Zeitgutschrift. Erfasse zuerst Arbeitszeit, Berufsschule oder Abwesenheit.");
  }

  const targetMinutes = figures.targetMinutes;
  const actualMinutes = figures.workedMinutes + figures.creditMinutes;
  const balanceMinutes = actualMinutes - targetMinutes;
  await client.query(
    "UPDATE workdays SET target_minutes = $3, schedule_id = $4, actual_minutes = $5, balance_minutes = $6, status = 'closed', closed_at = now(), closed_automatically = $7, updated_at = now() WHERE id = $1 AND user_id = $2",
    [day.id, userId, targetMinutes, figures.scheduleId, actualMinutes, balanceMinutes, automatic],
  );
  // A reopened day gets a new key per closing; the unique constraint still prevents double booking.
  const closings = (await client.query("SELECT count(*)::int AS n FROM ledger_entries WHERE user_id = $1 AND workday_id = $2 AND entry_type = 'daily_balance'", [userId, day.id])).rows[0].n as number;
  await client.query(
    "INSERT INTO ledger_entries (user_id, workday_id, entry_type, amount_minutes, source_key) VALUES ($1, $2, 'daily_balance', $3, $4)",
    [userId, day.id, balanceMinutes, "daily:" + localDate + (closings ? ":" + (closings + 1) : "")],
  );
  await audit(client, userId, { action: "workday.closed", entityType: "workday", entityId: day.id, details: { localDate, targetMinutes, actualMinutes, balanceMinutes, ...(automatic && { automatic }) } });
  // Only noted here, in the same transaction. The worker sends it later, if the account wants it.
  // The daily run is no news. Catching up on older days must not flood the outbox that all accounts share.
  if (!automatic && localDate >= addDays(today, -1)) await enqueueNotification(client, userId, "day_closed", localDate);
  return { localDate, actualMinutes, targetMinutes, balanceMinutes };
}

/** Days the server closed can still be reopened by a change. From now on they cannot; returns them. */
export async function finalizeWorkdays(client: PoolClient, userId: string, from: string, to: string): Promise<string[]> {
  const days = (await client.query("UPDATE workdays SET closed_automatically = false, updated_at = now() WHERE user_id = $1 AND closed_automatically AND local_date BETWEEN $2::date AND $3::date RETURNING id, local_date", [userId, from, to])).rows;
  for (const day of days) await audit(client, userId, { action: "workday.finalized", entityType: "workday", entityId: day.id, details: { localDate: day.local_date } });
  return days.map((day) => day.local_date);
}

/**
 * Closes every past day of the period that has something to close, and names the days that cannot be closed yet.
 * The server leaves working days without any booking open: nobody should lose a day's hours unnoticed.
 */
export async function closeWorkdays(client: PoolClient, userId: string, from: string, to: string, automatic = false) {
  const today = (await client.query("SELECT (now() AT TIME ZONE timezone)::date AS today FROM app_users WHERE id = $1", [userId])).rows[0].today as string;
  if (!automatic) await finalizeWorkdays(client, userId, from, to);
  const closed = new Set((await client.query("SELECT local_date FROM workdays WHERE user_id = $1 AND status = 'closed' AND local_date BETWEEN $2::date AND $3::date", [userId, from, to])).rows.map((row) => row.local_date as string));
  const dates: string[] = [];
  const skipped: Array<{ date: string; reason: string }> = [];
  // Never today: whoever is on a break could not clock in again.
  for (const day of await calculateDays(client, userId, from, to < today ? to : addDays(today, -1))) {
    if (closed.has(day.localDate) || isFreeDay(day) || !(day.hasWork || day.hasCredit || (!automatic && (day.hasOpenEntry || day.targetMinutes)))) continue;
    try { await closeWorkday(client, userId, day.localDate, automatic); dates.push(day.localDate); }
    // Thrown before anything is booked, so the other days can still be closed.
    catch (error) { if (!(error instanceof ApiError)) throw error; skipped.push({ date: day.localDate, reason: error.message }); }
  }
  return { dates, skipped };
}

/** Closes the recorded days of all accounts, once a day in the morning of their time zone. Returns the accounts that failed. */
export async function closeDueDays(now = new Date()): Promise<Array<{ userId: string; error: unknown }>> {
  // Marked first: parallel workers share the accounts, and a broken one is tried again the next day, not every minute.
  const due = await pool.query(
    `UPDATE app_users SET days_closed_on = ($1::timestamptz AT TIME ZONE timezone)::date
     WHERE id IN (
       -- An account someone is changing right now gets its turn in the next minute; waiting while holding other accounts could deadlock.
       SELECT id FROM app_users
       WHERE EXTRACT(HOUR FROM $1::timestamptz AT TIME ZONE timezone) >= $2 AND days_closed_on IS DISTINCT FROM ($1::timestamptz AT TIME ZONE timezone)::date
       ORDER BY id FOR NO KEY UPDATE SKIP LOCKED
     )
     RETURNING id, days_closed_on`,
    [now, MISSING_DAY_HOUR],
  );
  const failed: Array<{ userId: string; error: unknown }> = [];
  for (const { id: userId, days_closed_on: today } of due.rows) {
    try {
      const last = addDays(today, -1);
      const first = await withUserTransaction(userId, async (client) => {
        // Work past midnight can reach into a day without a row of its own, e.g. after an entry there was deleted.
        return (await client.query(
          `SELECT MIN(local_date) AS first FROM (
             SELECT local_date FROM workdays WHERE user_id = $1 AND status = 'open'
             UNION ALL
             SELECT s.first_day + g.n FROM (
               SELECT (e.starts_at AT TIME ZONE u.timezone)::date AS first_day, ((e.ends_at - interval '1 microsecond') AT TIME ZONE u.timezone)::date AS last_day
               FROM time_entries e JOIN app_users u ON u.id = e.user_id WHERE e.user_id = $1 AND e.entry_type = 'work'
             ) s CROSS JOIN LATERAL generate_series(1, s.last_day - s.first_day) AS g(n)
             WHERE NOT EXISTS (SELECT 1 FROM workdays w WHERE w.user_id = $1 AND w.local_date = s.first_day + g.n)
           ) days WHERE local_date < $2::date`,
          [userId, today],
        )).rows[0].first as string | null;
      });
      // A year at a time: an entry from decades ago must not hold the account and the server for all days since.
      for (let from = first; from && from <= last; from = addDays(from, 366)) {
        const to = addDays(from, 365);
        await withUserTransaction(userId, (client) => closeWorkdays(client, userId, from as string, to < last ? to : last, true));
      }
    } catch (error) { failed.push({ userId, error }); }
  }
  return failed;
}
