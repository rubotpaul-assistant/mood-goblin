import { describe, expect, it } from "vitest";
import {
  DASHBOARD_LINK,
  dashboardRange,
  dashboardSummary,
  moodDashboard,
} from "../src/domain/dashboard.js";

/** Makes a check-in out of the names chosen in it. */
const checkIn = (...names: string[]) => ({
  selections: names.map((name) => ({
    emotionId: name.toLowerCase(),
    emotionName: name,
  })),
});

describe("mood dashboard", () => {
  it("groups a week of feelings into the wheel and its top three", () => {
    const dashboard = moodDashboard(
      [
        checkIn("Furious", "Lonely"),
        checkIn("Frustrated"),
        checkIn("Frustrated", "Proud"),
        checkIn("Hopeful"),
        checkIn("Settled"),
      ],
      [],
    );
    expect(dashboard).toEqual({
      version: 1,
      goblin: "mood",
      empty: false,
      main: { value: "5", label: "check-ins" },
      line: "This week, in your own words",
      bubbles: [
        { glyph: "angry", value: "3 times", label: "Angry" },
        { glyph: "happy", value: "2 times", label: "Happy" },
        { glyph: "calm", value: "1 time", label: "Calm" },
      ],
      action: { label: "Check in", say: "I'd like to check in." },
      link: DASHBOARD_LINK,
      wheel: [
        {
          name: "Happy",
          count: 2,
          shades: [
            { name: "Hopeful", count: 1 },
            { name: "Proud", count: 1 },
          ],
        },
        { name: "Calm", count: 1, shades: [{ name: "Settled", count: 1 }] },
        {
          name: "Angry",
          count: 3,
          shades: [
            { name: "Frustrated", count: 2 },
            { name: "Furious", count: 1 },
          ],
        },
        { name: "Sad", count: 1, shades: [{ name: "Lonely", count: 1 }] },
      ],
    });
    expect(dashboardSummary(dashboard)).toBe(
      `5 check-ins in the last seven days: Angry 3, Happy 2, Calm 1. Dashboard: ${DASHBOARD_LINK}`,
    );
  });

  it("stays calm when there is nothing to count", () => {
    const dashboard = moodDashboard([], []);
    expect(dashboard).toMatchObject({
      empty: true,
      main: null,
      line: "No check-ins this week yet",
      bubbles: [],
      wheel: [],
      action: { label: "Check in" },
    });
    expect(dashboardSummary(dashboard)).toBe(
      `No check-ins this week yet. Dashboard: ${DASHBOARD_LINK}`,
    );
  });

  it("speaks of one check-in in the singular", () => {
    const dashboard = moodDashboard([checkIn("Angry")], []);
    expect(dashboard.main).toEqual({ value: "1", label: "check-in" });
    // Someone's own word can be the primary itself.
    expect(dashboard.wheel).toEqual([
      { name: "Angry", count: 1, shades: [{ name: "Angry", count: 1 }] },
    ]);
    expect(dashboardSummary(dashboard)).toContain(
      "1 check-in in the last seven days: Angry 1.",
    );
  });

  it("uses aliases, and sorts words it doesn't know under Other", () => {
    const dashboard = moodDashboard(
      [checkIn("Wobbly", "Spacious")],
      [{ id: "wobbly", name: "Wobbly", aliases: ["nervous"] }],
    );
    expect(dashboard.wheel).toEqual([
      { name: "Afraid", count: 1, shades: [{ name: "Wobbly", count: 1 }] },
      { name: "Other", count: 1, shades: [{ name: "Spacious", count: 1 }] },
    ]);
    expect(dashboard.bubbles.map(({ glyph }) => glyph)).toEqual([
      "afraid",
      "other",
    ]);
  });

  it("keeps a renamed emotion's older check-ins under the same primary", () => {
    const renamed = [{ id: "wobbly", name: "Nervous", aliases: [] }];
    expect(moodDashboard([checkIn("Wobbly")], renamed).wheel).toEqual([
      { name: "Afraid", count: 1, shades: [{ name: "Wobbly", count: 1 }] },
    ]);
  });

  it("counts one word once, however it was capitalized", () => {
    expect(
      moodDashboard([checkIn("Proud"), checkIn("proud")], []).wheel,
    ).toEqual([
      { name: "Happy", count: 2, shades: [{ name: "Proud", count: 2 }] },
    ]);
  });

  it("shortens a very long name and groups a large number", () => {
    const long = "🌊".repeat(40);
    const dashboard = moodDashboard(
      Array.from({ length: 1234 }, () => checkIn(long)),
      [],
    );
    expect(dashboard.main?.value).toBe("1,234");
    expect(dashboard.bubbles[0]?.value).toBe("1,234 times");
    expect(dashboard.wheel[0]?.shades[0]?.name).toBe(`${"🌊".repeat(23)}…`);
    expect(dashboardSummary(dashboard)).toContain("Other 1,234.");
  });

  it("looks at exactly the seven days ending now", () => {
    expect(dashboardRange(new Date("2026-12-23T20:15:00-08:00"))).toEqual({
      start: "2026-12-17T04:15:00.000Z",
      end: "2026-12-24T04:15:00.000Z",
    });
  });
});
