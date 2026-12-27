import { z } from "zod";
import { pool } from "@/lib/auth";
import { ApiError, readRoute, writeRoute } from "@/server/api";
import { loadVacation, saveEntitlement } from "@/server/vacation";

export const runtime = "nodejs";

// A few years only, because every year between the first entry and the shown one is counted.
const year = z.coerce.number().int().refine((value) => Math.abs(value - new Date().getUTCFullYear()) <= 5);
const halves = z.number().multipleOf(0.5);
const schema = z.object({ year, days: halves.min(0).max(366), carriedDays: halves.min(-366).max(366).nullable() });

export const GET = readRoute("Urlaubskonto konnte nicht geladen werden.", async ({ userId, query, employer }) => {
  const parsed = year.safeParse(query.get("year") ?? "");
  if (!parsed.success) throw new ApiError("Das Urlaubskonto gibt es nur für fünf Jahre vor und nach dem aktuellen.", 400);
  return { account: await loadVacation(pool, userId, parsed.data, employer?.from) };
});

export const POST = writeRoute({ schema, invalid: "Bitte gib ganze oder halbe Urlaubstage an.", failed: "Urlaubsanspruch konnte nicht gespeichert werden." }, async ({ client, userId, value }) => {
  await saveEntitlement(client, userId, value);
  return { body: { account: await loadVacation(client, userId, value.year) } };
});
