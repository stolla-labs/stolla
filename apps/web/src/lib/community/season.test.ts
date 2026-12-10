import { beforeEach, describe, expect, it } from "vitest";
import {
  archiveCurrentSeason,
  evaluateSeasonWindow,
  readSeasonStore,
  saveSeason,
  validateSeasonInput,
} from "./season";

describe("governance season window & archive (#515)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("evaluates upcoming, active, and ended date windows accurately", () => {
    const season = {
      id: "s1",
      name: "Season 1",
      startDate: "2026-06-01",
      endDate: "2026-06-30",
      tag: "S1",
    };

    expect(evaluateSeasonWindow(season, Date.parse("2026-05-25T12:00:00Z"))).toMatchObject({
      status: "upcoming",
      startsInDays: 7,
    });
    expect(evaluateSeasonWindow(season, Date.parse("2026-06-15T12:00:00Z"))).toMatchObject({
      status: "active",
    });
    expect(evaluateSeasonWindow(season, Date.parse("2026-07-02T00:00:00Z"))).toEqual({
      status: "ended",
    });
  });

  it("automatically moves ended seasons into archived history on read", () => {
    const activeTime = Date.parse("2026-06-10T12:00:00Z");
    saveSeason(
      "comm-s1",
      { name: "June Grants", startDate: "2026-06-01", endDate: "2026-06-30", tag: "grants" },
      activeTime,
    );

    const storeDuring = readSeasonStore("comm-s1", activeTime);
    expect(storeDuring.current?.name).toBe("June Grants");
    expect(storeDuring.archived).toHaveLength(0);

    const afterEnd = Date.parse("2026-07-05T00:00:00Z");
    const storeAfter = readSeasonStore("comm-s1", afterEnd);
    expect(storeAfter.current).toBeNull();
    expect(storeAfter.archived).toHaveLength(1);
    expect(storeAfter.archived[0].name).toBe("June Grants");
  });

  it("validates date ranges and supports manual archiving", () => {
    expect(
      validateSeasonInput({
        name: "Invalid",
        startDate: "2026-07-10",
        endDate: "2026-07-01",
      }),
    ).toMatch(/End date must be on or after/i);

    saveSeason(
      "comm-s2",
      { name: "Summer Cycle", startDate: "2026-06-01", endDate: "2026-06-30" },
      Date.parse("2026-06-05T00:00:00Z"),
    );
    const archived = archiveCurrentSeason("comm-s2", Date.parse("2026-06-05T00:00:00Z"));
    expect(archived.current).toBeNull();
    expect(archived.archived).toHaveLength(1);
  });
});
