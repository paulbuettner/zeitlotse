import { describe, expect, it } from "vitest";
import { addMonths, eachDay, freePeriods, isoWeekday, monthWeeks } from "./entries";

describe("calendar entries", () => {
  it("lists the days of a period and ends on the last date there is", () => {
    expect(eachDay("2028-02-28", "2028-03-01")).toEqual(["2028-02-28", "2028-02-29", "2028-03-01"]);
    expect(eachDay("2026-01-02", "2026-01-01")).toEqual([]);
    expect(eachDay("9999-12-30", "9999-12-31")).toEqual(["9999-12-30", "9999-12-31"]);
    expect(eachDay("0001-01-01", "9999-12-31", 2)).toEqual(["0001-01-01", "0001-01-02"]);
  });

  it("leaves occupied days out of a period", () => {
    expect(freePeriods("2026-12-23", "2026-12-31", new Set(["2026-12-25", "2026-12-26"]))).toEqual([
      { startsOn: "2026-12-23", endsOn: "2026-12-24" },
      { startsOn: "2026-12-27", endsOn: "2026-12-31" },
    ]);
    expect(freePeriods("2026-12-25", "2026-12-25", new Set(["2026-12-25"]))).toEqual([]);
  });

  it("builds full weeks from Monday to Sunday", () => {
    const weeks = monthWeeks("2027-02");
    expect(weeks.map((week) => week[0])).toEqual(["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"]);
    const december = monthWeeks("2026-12");
    expect([december[0][0], december.at(-1)?.at(-1)]).toEqual(["2026-11-30", "2027-01-03"]);
    expect(december.flat().every((date, index) => isoWeekday(date) === (index % 7) + 1)).toBe(true);
  });

  it("moves across the turn of the year", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
  });
});
