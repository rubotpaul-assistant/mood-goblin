import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ReminderOccurrenceRepository } from "../src/persistence/reminder-occurrence-repository.js";
import { ReminderRepository } from "../src/persistence/reminder-repository.js";

const directories: string[] = [];
afterEach(() =>
  directories.splice(0).forEach((path) => rmSync(path, { recursive: true })),
);

const setup = () => {
  const directory = mkdtempSync(join(tmpdir(), "mood-occurrences-"));
  directories.push(directory);
  const path = join(directory, "mood.sqlite");
  const reminders = new ReminderRepository(
    path,
    () => new Date("2026-12-08T10:00:00Z"),
    () => "schedule",
  );
  reminders.create({
    name: "Morning",
    daysOfWeek: [2],
    localTime: "08:30",
    timezone: "America/Los_Angeles",
    enabled: true,
    quietHours: null,
  });
  reminders.close();
  return path;
};

describe("ReminderOccurrenceRepository", () => {
  it("records an occurrence once and returns the authoritative record on retry", () => {
    const path = setup();
    const repository = new ReminderOccurrenceRepository(
      path,
      () => new Date("2026-12-08T16:30:00Z"),
    );
    const first = repository.record("schedule", "2026-12-08", "08:30");
    const second = repository.record("schedule", "2026-12-08", "08:30");
    expect(first).toEqual({
      occurrence: {
        id: "schedule:2026-12-08:08:30",
        scheduleId: "schedule",
        localDate: "2026-12-08",
        localTime: "08:30",
        deliveredAt: "2026-12-08T16:30:00.000Z",
      },
      replayed: false,
    });
    expect(second).toEqual({ occurrence: first.occurrence, replayed: true });
    expect(repository.get(first.occurrence.id)).toEqual(first.occurrence);
    const schedules = new ReminderRepository(path);
    schedules.delete("schedule");
    expect(repository.get(first.occurrence.id)).toBeNull();
    schedules.close();
    repository.close();
  });

  it.each([
    ["", "2026-12-08", "08:30"],
    ["schedule", "2026-02-30", "08:30"],
    ["schedule", "2026-12-08", "24:00"],
  ])("rejects invalid identity parts", (scheduleId, date, time) => {
    const repository = new ReminderOccurrenceRepository(setup());
    expect(() => repository.record(scheduleId, date, time)).toThrow(TypeError);
    repository.close();
  });

  it("rejects an occurrence for an unknown schedule", () => {
    const repository = new ReminderOccurrenceRepository(setup());
    expect(() => repository.record("missing", "2026-12-08", "08:30")).toThrow();
    repository.close();
  });

  it("persists occurrences across restarts", () => {
    const path = setup();
    const first = new ReminderOccurrenceRepository(path);
    const saved = first.record("schedule", "2026-12-08", "08:30").occurrence;
    first.close();
    const reopened = new ReminderOccurrenceRepository(path);
    expect(reopened.get(saved.id)).toEqual(saved);
    reopened.close();
  });
});
