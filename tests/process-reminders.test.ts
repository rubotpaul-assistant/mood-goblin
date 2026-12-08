import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ReminderOccurrenceRepository } from "../src/persistence/reminder-occurrence-repository.js";
import { ReminderRepository } from "../src/persistence/reminder-repository.js";
import { processReminderOccurrences } from "../src/reminders/process-reminders.js";

const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

const repositories = () => {
  const directory = mkdtempSync(join(tmpdir(), "mood-process-reminders-"));
  directories.push(directory);
  const path = join(directory, "mood.sqlite");
  const reminders = new ReminderRepository(path, undefined, () => "schedule");
  const occurrences = new ReminderOccurrenceRepository(
    path,
    () => new Date("2026-12-08T18:27:00Z"),
  );
  return { reminders, occurrences };
};

describe("processReminderOccurrences", () => {
  it("records the newest eligible occurrence and makes retries idempotent", () => {
    const { reminders, occurrences } = repositories();
    reminders.create({
      name: "Check in",
      daysOfWeek: [2],
      localTime: "10:00",
      timezone: "America/Los_Angeles",
      enabled: true,
    });

    const first = processReminderOccurrences(
      reminders,
      occurrences,
      new Date("2026-12-08T17:00:00Z"),
      new Date("2026-12-08T18:27:00Z"),
    );
    const retry = processReminderOccurrences(
      reminders,
      occurrences,
      new Date("2026-12-08T17:00:00Z"),
      new Date("2026-12-08T18:27:00Z"),
    );

    expect(first).toMatchObject([
      {
        occurrence: {
          scheduleId: "schedule",
          localDate: "2026-12-08",
          localTime: "10:00",
        },
        replayed: false,
      },
    ]);
    expect(retry).toEqual([
      { occurrence: first[0]!.occurrence, replayed: true },
    ]);
    occurrences.close();
    reminders.close();
  });

  it("skips disabled schedules and rejects invalid windows", () => {
    const { reminders, occurrences } = repositories();
    reminders.create({
      name: "Disabled",
      daysOfWeek: [2],
      localTime: "10:00",
      timezone: "UTC",
    });
    expect(
      processReminderOccurrences(
        reminders,
        occurrences,
        new Date("2026-12-08T09:00:00Z"),
        new Date("2026-12-08T11:00:00Z"),
      ),
    ).toEqual([]);
    expect(() =>
      processReminderOccurrences(
        reminders,
        occurrences,
        new Date("invalid"),
        new Date(),
      ),
    ).toThrow(TypeError);
    expect(() =>
      processReminderOccurrences(
        reminders,
        occurrences,
        new Date("2026-12-08T11:00:00Z"),
        new Date("2026-12-08T11:00:00Z"),
      ),
    ).toThrow(RangeError);
    occurrences.close();
    reminders.close();
  });
});
