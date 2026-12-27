import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { selectPublicHolidays, type PublicHoliday } from "@/domain/holiday/public-holidays";
import { readLimitedBody } from "@/server/request-body";
import { ensureWorkday, reopenWorkdays } from "@/server/workdays";

const KEEP_MS = 24 * 60 * 60_000;
type Cached = { payload: Promise<unknown>; until: number };
/** Answers per year. Global, because every route may be bundled with its own copy of this module. */
export const holidayCache = ((globalThis as { __zeitlotseHolidays?: Map<number, Cached> }).__zeitlotseHolidays ??= new Map());

/**
 * Asks the holiday service at most once a day for each year, or it might block this server and with it
 * all accounts. Never call this inside a transaction: no connection may wait for it.
 */
export async function loadPublicHolidays(year: number, federalState: string): Promise<PublicHoliday[]> {
  let cached = holidayCache.get(year);
  if (!cached || cached.until <= Date.now()) {
    cached = { payload: fetchHolidays(year), until: Date.now() + KEEP_MS };
    holidayCache.set(year, cached);
  }
  try { return selectPublicHolidays(await cached.payload, year, federalState); }
  catch (error) {
    if (holidayCache.get(year) === cached) holidayCache.delete(year);
    throw error;
  }
}

async function fetchHolidays(year: number): Promise<unknown> {
  const response = await fetch(`https://nagerholidays.com/api/v4/Holidays/DE/${year}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) throw new Error("HOLIDAY_SOURCE_UNAVAILABLE");
  const body = await readLimitedBody(response, 256 * 1024);
  if (!body) throw new Error("HOLIDAY_SOURCE_INVALID");
  return JSON.parse(new TextDecoder().decode(body));
}

/** Enters the holidays on free days and returns their dates. */
export async function insertPublicHolidays(client: PoolClient, userId: string, holidays: PublicHoliday[]): Promise<string[]> {
  const dates: string[] = [];
  for (const holiday of holidays) {
    const inserted = await client.query(
      `INSERT INTO absences (user_id, absence_type, starts_on, ends_on, description, status, idempotency_key)
       SELECT $1, 'public_holiday', $2::date, $2::date, $3, 'confirmed', $4
       WHERE NOT EXISTS (SELECT 1 FROM absences WHERE user_id = $1 AND status = 'confirmed' AND starts_on <= $2::date AND ends_on >= $2::date)
         AND NOT EXISTS (SELECT 1 FROM school_days WHERE user_id = $1 AND local_date = $2::date AND status <> 'cancelled')
         AND NOT EXISTS (SELECT 1 FROM workdays WHERE user_id = $1 AND local_date = $2::date AND status = 'closed' AND NOT closed_automatically)`,
      [userId, holiday.date, holiday.name, randomUUID()],
    );
    if (!inserted.rowCount) continue;
    dates.push(holiday.date);
    await reopenWorkdays(client, userId, holiday.date, holiday.date, "Feiertag eingetragen");
    await ensureWorkday(client, userId, holiday.date);
  }
  return dates;
}
