import { describe, expect, it, vi } from "vitest";
import { guessKind, parseCalendar, standbyDays } from "./ical";

const calendar = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events.flatMap((event, index) => ["BEGIN:VEVENT", "UID:" + (event.includes("UID:") ? "" : "e" + index), ...event.split("\n"), "END:VEVENT"]).filter((line) => line !== "UID:"), "END:VCALENDAR"].join("\r\n");
const read = (content: string, from = "2027-01-01", to = "2027-12-31") => parseCalendar(content, "Europe/Berlin", from, to).events;

describe("iCal import", () => {
  it("reads all-day events with the exclusive end date", () => {
    const [vacation, single] = read(calendar("SUMMARY:Urlaub Ostsee\nDTSTART;VALUE=DATE:20270705\nDTEND;VALUE=DATE:20270717", "SUMMARY:Neujahr\nDTSTART;VALUE=DATE:20270101")).reverse();
    expect(vacation).toMatchObject({ title: "Urlaub Ostsee", startsOn: "2027-07-05", endsOn: "2027-07-16", time: null });
    expect(single).toMatchObject({ startsOn: "2027-01-01", endsOn: "2027-01-01" });
  });

  it("converts times to the account's time zone", () => {
    const events = read(calendar(
      "SUMMARY:UTC\nDTSTART:20270701T230000Z\nDTEND:20270702T010000Z",
      "SUMMARY:Zone\nDTSTART;TZID=America/New_York:20270801T200000\nDTEND;TZID=America/New_York:20270801T210000",
      "SUMMARY:Ohne Zone\nDTSTART:20270901T080000\nDTEND:20270901T100000",
    ));
    expect(events.map(({ startsOn, time, minutes }) => [startsOn, time?.from, time?.to, minutes])).toEqual([
      ["2027-07-02", "01:00", "03:00", 120], ["2027-08-02", "02:00", "03:00", 60], ["2027-09-01", "08:00", "10:00", 120],
    ]);
  });

  it("writes out recurring events with exceptions and stays within the period", () => {
    const events = read(calendar(
      "UID:s\nSUMMARY:Berufsschule\nDTSTART;TZID=Europe/Berlin:20260901T080000\nDTEND;TZID=Europe/Berlin:20260901T130000\nRRULE:FREQ=WEEKLY;BYDAY=TU\nEXDATE;TZID=Europe/Berlin:20270112T080000",
      "UID:s\nRECURRENCE-ID;TZID=Europe/Berlin:20270119T080000\nSUMMARY:Berufsschule verlegt\nDTSTART;TZID=Europe/Berlin:20270120T080000\nDTEND;TZID=Europe/Berlin:20270120T130000",
      "UID:s\nRECURRENCE-ID;TZID=Europe/Berlin:20270126T080000\nSTATUS:CANCELLED\nSUMMARY:Berufsschule\nDTSTART;TZID=Europe/Berlin:20270126T080000\nDTEND;TZID=Europe/Berlin:20270126T130000",
    ), "2027-01-01", "2027-02-03");
    expect(events.map((event) => event.startsOn)).toEqual(["2027-01-05", "2027-01-20", "2027-02-02"]);
  });

  it("limits the number of events and rejects other files", () => {
    const { events, truncated } = parseCalendar(calendar("SUMMARY:Oft\nDTSTART:20270101T000000Z\nDTEND:20270101T000100Z\nRRULE:FREQ=MINUTELY"), "Europe/Berlin", "2027-01-01", "2027-12-31");
    expect([events.length, truncated]).toEqual([400, true]);
    expect(() => read("<html>")).toThrow("iCal");
    expect(() => read("")).toThrow("iCal");
  });

  it("gives up on a rule that never matches and keeps the other events", () => {
    const rules = ["DAILY;BYMONTH=2;BYMONTHDAY=30", "WEEKLY;BYMONTH=2;BYMONTHDAY=30", "HOURLY;BYMONTH=2;BYMONTHDAY=30", "SECONDLY;BYMONTH=2;BYMONTHDAY=30", "MONTHLY;BYMONTHDAY=30;BYMONTH=2", "YEARLY;BYMONTHDAY=30;BYMONTH=2"];
    for (const rule of rules) {
      const { events, truncated } = parseCalendar(calendar("SUMMARY:Nie\nDTSTART:20270101T080000Z\nRRULE:FREQ=" + rule, "SUMMARY:Urlaub\nDTSTART;VALUE=DATE:20270705"), "Europe/Berlin", "2027-01-01", "2027-12-31");
      expect(events.filter((event) => event.title === "Urlaub")).toHaveLength(1);
      expect(typeof truncated).toBe("boolean");
    }
  }, 20_000);

  it("keeps the other events and series after a senseless rule, even on a slow computer", () => {
    const file = calendar("SUMMARY:Nie\nDTSTART:20270101T080000Z\nRRULE:FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30", "SUMMARY:Schule\nDTSTART;VALUE=DATE:20270104\nRRULE:FREQ=WEEKLY;COUNT=3", "SUMMARY:Urlaub\nDTSTART;VALUE=DATE:20270705");
    const titles = () => parseCalendar(file, "Europe/Berlin", "2027-01-01", "2027-12-31").events.map((event) => event.title);
    expect(titles()).toEqual(["Schule", "Schule", "Schule", "Urlaub"]);
    let clock = 0;
    const now = vi.spyOn(Date, "now").mockImplementation(() => ++clock);
    try { expect(titles()).toEqual(["Schule", "Schule", "Schule", "Urlaub"]); } finally { now.mockRestore(); }
  }, 20_000);

  it("stops after a few seconds even if every single date is expensive", () => {
    const costly = "DTSTART;VALUE=DATE:19900101\nRRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=300";
    const started = Date.now();
    expect(parseCalendar(calendar(...Array.from({ length: 1000 }, (_, index) => "UID:" + index + "\n" + costly)), "Europe/Berlin", "2027-01-01", "2027-12-31").truncated).toBe(true);
    expect(Date.now() - started).toBeLessThan(4_500);
  }, 10_000);

  it("does not multiply events and exceptions with the same id", () => {
    const same = (count: number, exception = "") => Array.from({ length: count }, () => "UID:a\nDTSTART:20270101T080000Z" + exception);
    expect(parseCalendar(calendar(...same(500), ...same(500, "\nRECURRENCE-ID:20270101T080000Z")), "Europe/Berlin", "2027-01-01", "2027-12-31").truncated).toBe(true);
  });

  it("leaves out events that no entry can hold", () => {
    const events = read(calendar("SUMMARY:Bereitschaft\nDTSTART:20270101T000000Z\nDTEND:99991231T230000Z", "SUMMARY:Urlaub\nDTSTART;VALUE=DATE:00010101\nDTEND;VALUE=DATE:99991231", "SUMMARY:Jahr\nDTSTART;VALUE=DATE:20270101\nDTEND;VALUE=DATE:20280101"));
    expect(events.map((event) => event.title)).toEqual(["Jahr"]);
  });

  it("books standby on the day it starts", () => {
    const [night, weekend] = read(calendar("SUMMARY:Rufbereitschaft\nDTSTART:20270111T160000\nDTEND:20270112T070000", "SUMMARY:Winterdienst\nDTSTART:20270115T160000\nDTEND:20270118T070000"));
    expect(standbyDays(night)).toEqual([{ date: "2027-01-11", minutes: 900 }]);
    expect(standbyDays(weekend)).toEqual([{ date: "2027-01-15", minutes: 1440 }, { date: "2027-01-16", minutes: 1440 }, { date: "2027-01-17", minutes: 900 }]);
  });

  it("keeps a shift on its days when the clocks change", () => {
    const [spring, week, autumn] = read(calendar("SUMMARY:A\nDTSTART:20271025T080000\nDTEND:20271101T080000", "SUMMARY:B\nDTSTART:20271030T090000\nDTEND:20271031T090000", "SUMMARY:C\nDTSTART:20270327T080000\nDTEND:20270328T080100"));
    expect(standbyDays(week).map((item) => item.date)).toEqual(["2027-10-25", "2027-10-26", "2027-10-27", "2027-10-28", "2027-10-29", "2027-10-30", "2027-10-31"]);
    expect(standbyDays(autumn)).toEqual([{ date: "2027-10-30", minutes: 1440 }]);
    expect(standbyDays(spring)).toEqual([{ date: "2027-03-27", minutes: 1381 }]);
  });

  it("continues a series whose end falls into the skipped hour in spring", () => {
    const events = read(calendar("SUMMARY:Nacht\nDTSTART;TZID=Europe/Berlin:20270102T180000\nDTEND;TZID=Europe/Berlin:20270103T020000\nRRULE:FREQ=WEEKLY;COUNT=30"));
    expect(events).toHaveLength(30);
    expect(events.find((event) => event.startsOn === "2027-03-27")).toMatchObject({ time: { from: "18:00", to: "03:00" }, minutes: 480 });
  });

  it("reads single dates of a series, also those moved from after the period", () => {
    expect(read(calendar("UID:a\nSUMMARY:Einzeln\nRECURRENCE-ID:20270510T080000Z\nDTSTART:20270511T080000Z\nDTEND:20270511T090000Z")).map((event) => event.startsOn)).toEqual(["2027-05-11"]);
    const moved = read(calendar("UID:b\nSUMMARY:Serie\nDTSTART:20271110T080000Z\nRRULE:FREQ=MONTHLY", "UID:b\nSUMMARY:Vorgezogen\nRECURRENCE-ID:20280110T080000Z\nDTSTART:20271220T080000Z"));
    expect(moved.map((event) => event.startsOn)).toEqual(["2027-11-10", "2027-12-10", "2027-12-20"]);
  });

  it("reads the end in its own time zone", () => {
    expect(read(calendar("SUMMARY:Flug\nDTSTART;TZID=Europe/Berlin:20270510T080000\nDTEND;TZID=America/New_York:20270510T080000"))[0].minutes).toBe(360);
  });

  it("suggests a kind from the title", () => {
    expect(["Rufbereitschaft KW 3", "Sommerurlaub", "Sonderurlaub Umzug", "Karfreitag", "Berufsschule", "Unbezahlter Urlaub", "Freistellung Prüfung", "Zahnarzt"].map(guessKind)).toEqual(["standby", "vacation", "day_off", "public_holiday", "school", "leave_unpaid", "leave_paid", null]);
  });
});
