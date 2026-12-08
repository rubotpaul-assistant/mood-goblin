import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ReminderRepository } from "../src/persistence/reminder-repository.js";

const directories: string[] = [];
afterEach(() =>
  directories.splice(0).forEach((path) => rmSync(path, { recursive: true })),
);
const database = () => {
  const directory = mkdtempSync(join(tmpdir(), "mood-reminders-"));
  directories.push(directory);
  return join(directory, "data.sqlite");
};
const valid = {
  name: "Morning",
  daysOfWeek: [5, 1],
  localTime: "08:30",
  timezone: "America/Los_Angeles",
  quietHours: { start: "22:00", end: "07:00" },
};

describe("ReminderRepository", () => {
  it("starts disabled and persists schedules across restarts", () => {
    const path = database();
    const first = new ReminderRepository(
      path,
      () => new Date("2026-01-01T00:00:00Z"),
      () => "r1",
    );
    expect(first.create(valid)).toMatchObject({
      id: "r1",
      daysOfWeek: [1, 5],
      enabled: false,
      paused: false,
    });
    first.close();
    const second = new ReminderRepository(path);
    expect(second.list()).toHaveLength(1);
    expect(second.list()[0]?.quietHours).toEqual({
      start: "22:00",
      end: "07:00",
    });
    second.close();
  });

  it.each([
    [{ ...valid, daysOfWeek: [] }],
    [{ ...valid, daysOfWeek: new Array(1) }],
    [{ ...valid, daysOfWeek: [1, 1] }],
    [{ ...valid, localTime: "24:00" }],
    [{ ...valid, timezone: "Pacific-ish" }],
    [{ ...valid, timezone: "+01:00" }],
    [{ ...valid, timezone: "-0800" }],
    [{ ...valid, quietHours: { start: "10:00", end: "10:00" } }],
    [{ ...valid, enabled: 1 }],
  ])("rejects invalid schedules without writing", (input) => {
    const repo = new ReminderRepository(database());
    expect(() => repo.create(input)).toThrow(TypeError);
    expect(repo.list()).toEqual([]);
    repo.close();
  });

  it("updates and deletes schedules without replacing stable metadata", () => {
    const repo = new ReminderRepository(
      database(),
      (() => {
        const values = [
          new Date("2026-01-01T00:00:00Z"),
          new Date("2026-01-02T00:00:00Z"),
        ];
        return () => values.shift() ?? new Date("2026-01-02T00:00:00Z");
      })(),
      () => "r1",
    );
    repo.create(valid);
    expect(repo.update("r1", { paused: true, quietHours: null })).toMatchObject(
      {
        id: "r1",
        name: "Morning",
        paused: true,
        quietHours: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-02T00:00:00.000Z",
      },
    );
    expect(() => repo.update("r1", {})).toThrow(TypeError);
    repo.delete("r1");
    expect(repo.list()).toEqual([]);
    expect(() => repo.delete("r1")).toThrow("Reminder was not found");
    repo.close();
  });

  it.each([
    { name: null },
    { daysOfWeek: null },
    { localTime: null },
    { timezone: null },
    { enabled: null },
    { paused: null },
    { name: undefined },
  ])("rejects explicit nullish patch values without mutating", (patch) => {
    const repo = new ReminderRepository(database(), undefined, () => "r1");
    const original = repo.create(valid);
    expect(() => repo.update("r1", patch)).toThrow(TypeError);
    expect(repo.list()).toEqual([original]);
    repo.close();
  });
});
