import { describe, expect, it } from "vitest";
import type { ReminderSchedule } from "../src/domain/reminder.js";
import { newestEligibleOccurrence } from "../src/reminders/evaluate-schedule.js";

const schedule = (patch: Partial<ReminderSchedule> = {}): ReminderSchedule => ({
  id: "r1",
  name: "Morning",
  daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
  localTime: "08:30",
  timezone: "America/Los_Angeles",
  enabled: true,
  paused: false,
  quietHours: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...patch,
});

describe("newestEligibleOccurrence", () => {
  it("returns only the newest eligible missed occurrence", () => {
    expect(
      newestEligibleOccurrence(
        schedule(),
        new Date("2026-12-06T00:00:00Z"),
        new Date("2026-12-08T18:00:00Z"),
      ),
    ).toEqual({
      scheduleId: "r1",
      localDate: "2026-12-08",
      localTime: "08:30",
    });
  });

  it("stops after finding the newest occurrence in a long catch-up window", () => {
    const startedAt = performance.now();
    expect(
      newestEligibleOccurrence(
        schedule(),
        new Date("2026-10-01T00:00:00Z"),
        new Date("2026-12-08T18:00:00Z"),
      ),
    ).toEqual({
      scheduleId: "r1",
      localDate: "2026-12-08",
      localTime: "08:30",
    });
    expect(performance.now() - startedAt).toBeLessThan(1_000);
  });

  it("skips nonexistent spring-forward wall-clock times", () => {
    expect(
      newestEligibleOccurrence(
        schedule({ localTime: "02:30" }),
        new Date("2026-03-08T08:00:00Z"),
        new Date("2026-03-08T12:00:00Z"),
      ),
    ).toBeNull();
  });

  it("collapses a repeated fall-back wall-clock time", () => {
    expect(
      newestEligibleOccurrence(
        schedule({ localTime: "01:30" }),
        new Date("2026-11-01T07:00:00Z"),
        new Date("2026-11-01T11:00:00Z"),
      ),
    ).toEqual({
      scheduleId: "r1",
      localDate: "2026-11-01",
      localTime: "01:30",
    });
  });

  it("suppresses scheduled and actual quiet times and paused schedules", () => {
    const quiet = { start: "22:00", end: "09:00" };
    expect(
      newestEligibleOccurrence(
        schedule({ quietHours: quiet }),
        new Date("2026-12-08T15:00:00Z"),
        new Date("2026-12-08T18:00:00Z"),
      ),
    ).toBeNull();
    expect(
      newestEligibleOccurrence(
        schedule({ paused: true }),
        new Date("2026-12-08T15:00:00Z"),
        new Date("2026-12-08T18:00:00Z"),
      ),
    ).toBeNull();
  });
});
