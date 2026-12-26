// All dates are validated ISO calendar dates (YYYY-MM-DD), so lexical order is chronological.

/** A day without scheduled hours on which nothing counts, e.g. the weekend within a vacation. */
export const isFreeDay = (day: { scheduledMinutes: number | null; creditMinutes: number; hasWork: boolean; hasOpenEntry: boolean }): boolean =>
  day.scheduledMinutes === 0 && day.creditMinutes === 0 && !day.hasWork && !day.hasOpenEntry;

export const isClosableDate = (localDate: string, today: string): boolean => localDate <= today;

/** Today may only be closed once something was recorded; past days without bookings may be closed. */
export function hasCloseEvidence(localDate: string, today: string, hasEvidence: boolean, targetMinutes: number): boolean {
  return localDate !== today || targetMinutes === 0 || hasEvidence;
}
