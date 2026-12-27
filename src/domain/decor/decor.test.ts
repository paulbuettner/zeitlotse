import { describe, expect, it } from "vitest";
import { decorFor } from "./decor";

const all = { seasons: true, holidays: true };
const on = (day: string, allowed = all) => decorFor(new Date(day + "T12:00:00"), allowed);

describe("decorFor", () => {
  it.each([
    ["2026-12-27", "winter"], ["2027-02-28", "winter"], ["2027-03-01", "spring"], ["2027-06-01", "summer"], ["2027-09-01", "autumn"], ["2027-11-30", "autumn"],
    ["2026-12-01", "christmas"], ["2026-12-26", "christmas"], ["2026-12-31", "newyear"], ["2027-01-01", "newyear"], ["2027-01-02", "winter"],
    ["2027-02-14", "valentine"], ["2027-10-31", "halloween"],
  ])("%s is %s", (day, decor) => expect(on(day)).toBe(decor));

  it.each(["2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28", "2038-04-25", "2049-04-18", "2076-04-19", "2000-04-23"])("knows Easter Sunday %s", (sunday) => {
    const near = (days: number) => { const date = new Date(sunday + "T12:00:00"); date.setDate(date.getDate() + days); return decorFor(date, all); };
    expect([-3, -2, 0, 1, 2].map(near)).toEqual(["spring", "easter", "easter", "easter", "spring"]);
  });

  it("follows both switches", () => {
    expect(on("2026-12-24", { seasons: true, holidays: false })).toBe("winter");
    expect(on("2026-12-24", { seasons: false, holidays: true })).toBe("christmas");
    expect(on("2026-12-27", { seasons: false, holidays: true })).toBeNull();
    expect(on("2026-12-24", { seasons: false, holidays: false })).toBeNull();
  });
});
