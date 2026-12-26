import { z } from "zod";

export function isValidCalendarDate(value: string): boolean {
  // Only 1900 to 2199: loops over days would never end on 9999-12-31 and take far too long from the year 1.
  if (!/^(19|2[01])\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Validate both the ISO date shape and that the date exists on the Gregorian calendar. */
export const calendarDateSchema = z
  .string()
  .refine(isValidCalendarDate, "Ungültiges Kalenderdatum.");

/** Validate an ISO timestamp with an explicit UTC offset and a real calendar date. */
export const offsetDateTimeSchema = z
  .string()
  .datetime({ offset: true })
  .refine((value) => isValidCalendarDate(value.slice(0, 10)), "Ungültiges Kalenderdatum.");
