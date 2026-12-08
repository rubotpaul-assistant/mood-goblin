import { describe, expect, it } from "vitest";
import { CheckIn } from "../src/domain/check-in.js";
import { summarizeRange } from "../src/domain/summary.js";

const item = (
  occurredAt: string,
  selections: CheckIn["selections"],
): CheckIn => ({
  id: occurredAt,
  occurredAt,
  source: "spontaneous",
  reminderOccurrenceId: null,
  note: null,
  contextTags: [],
  selections,
  createdAt: occurredAt,
  updatedAt: occurredAt,
});

describe("summarizeRange", () => {
  it("counts samples, zero intensities, co-occurrences, and missing local dates", () => {
    const summary = summarizeRange(
      [
        item("2026-12-01T08:00:00Z", [
          { emotionId: "a", emotionName: "A", intensity: 0 },
          { emotionId: "b", emotionName: "B", intensity: null },
        ]),
        item("2026-12-01T20:00:00Z", [
          { emotionId: "a", emotionName: "A", intensity: 4 },
        ]),
        item("2026-12-03T08:00:00Z", [
          { emotionId: "b", emotionName: "B", intensity: null },
        ]),
      ],
      "2026-12-01T00:00:00Z",
      "2026-12-04T00:00:00Z",
      "UTC",
    );
    expect(summary).toMatchObject({
      checkInCount: 3,
      emotionCounts: { a: 2, b: 2 },
      recordedIntensityCount: 2,
      meanIntensity: 2,
      coOccurrenceCounts: { "a|b": 1 },
      observedLocalDates: ["2026-12-01", "2026-12-03"],
      missingLocalDates: ["2026-12-02"],
    });
  });
  it("changes date buckets with the reporting timezone", () => {
    const checkIns = [
      item("2026-12-02T01:00:00Z", [
        { emotionId: "a", emotionName: "A", intensity: null },
      ]),
    ];
    expect(
      summarizeRange(
        checkIns,
        "2026-12-01T00:00:00Z",
        "2026-12-03T00:00:00Z",
        "America/Los_Angeles",
      ).observedLocalDates,
    ).toEqual(["2026-12-01"]);
  });
  it("excludes check-ins outside the requested half-open range", () => {
    const summary = summarizeRange(
      [
        item("2026-11-30T23:59:59Z", [
          { emotionId: "outside", emotionName: "Outside", intensity: 5 },
        ]),
        item("2026-12-01T00:00:00Z", [
          { emotionId: "inside", emotionName: "Inside", intensity: 2 },
        ]),
        item("2026-12-02T00:00:00Z", [
          { emotionId: "outside", emotionName: "Outside", intensity: 5 },
        ]),
      ],
      "2026-12-01T00:00:00Z",
      "2026-12-02T00:00:00Z",
      "UTC",
    );
    expect(summary).toMatchObject({
      checkInCount: 1,
      emotionCounts: { inside: 1 },
      recordedIntensityCount: 1,
      meanIntensity: 2,
      observedLocalDates: ["2026-12-01"],
    });
  });
  it("requires explicit offsets on range bounds", () => {
    expect(() =>
      summarizeRange(
        [],
        "2026-12-01T00:00:00",
        "2026-12-02T00:00:00Z",
        "America/Los_Angeles",
      ),
    ).toThrow("start must be an ISO date-time.");
  });
});
