export type Decor = "winter" | "spring" | "summer" | "autumn" | "valentine" | "easter" | "halloween" | "christmas" | "newyear";

/** Easter Sunday as days since 1 March (Gauss, Gregorian calendar, valid from 1900 to 2099). */
function easterSunday(year: number): number {
  const d = (19 * (year % 19) + 24) % 30;
  const e = (2 * (year % 4) + 4 * (year % 7) + 6 * d + 5) % 7;
  const day = 21 + d + e;
  // Two exceptions of the rule: 26 April becomes the 19th, some 25 April the 18th.
  return day === 56 || day === 55 && d === 28 && year % 19 > 10 ? day - 7 : day;
}

function holidayDecor(date: Date): Decor | null {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  if (month === 12 && day === 31 || month === 1 && day === 1) return "newyear";
  if (month === 12 && day <= 26) return "christmas";
  if (month === 2 && day === 14) return "valentine";
  if (month === 10 && day === 31) return "halloween";
  if (month === 3 || month === 4) {
    const distance = (month === 4 ? 31 : 0) + day - 1 - easterSunday(date.getFullYear());
    // Good Friday to Easter Monday
    if (distance >= -2 && distance <= 1) return "easter";
  }
  return null;
}

/** Decoration for the calendar day of the date in local time. A special day comes before the season. */
export function decorFor(date: Date, allowed: { seasons: boolean; holidays: boolean }): Decor | null {
  const holiday = allowed.holidays ? holidayDecor(date) : null;
  if (holiday || !allowed.seasons) return holiday;
  // shortcut: seasons of the northern hemisphere, add the other half when someone runs Zeitlotse there
  return (["winter", "spring", "summer", "autumn"] as const)[Math.floor((date.getMonth() + 1) % 12 / 3)];
}
