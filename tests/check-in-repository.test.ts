import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ValidationError } from "../src/domain/emotion.js";
import { parseCheckIn } from "../src/domain/check-in.js";
import { CheckInRepository } from "../src/persistence/check-in-repository.js";
import {
  EmotionRepository,
  NotFoundError,
} from "../src/persistence/emotion-repository.js";

const dirs: string[] = [];
afterEach(() =>
  dirs
    .splice(0)
    .forEach((dir) => rmSync(dir, { recursive: true, force: true })),
);
const database = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "mood-check-in-"));
  dirs.push(dir);
  return join(dir, "mood.sqlite");
};

describe("CheckInRepository", () => {
  it("persists exact snapshots, zero and null intensities across restart", () => {
    const path = database();
    const emotions = new EmotionRepository(
      path,
      undefined,
      (() => {
        const ids = ["joy", "space"];
        return () => ids.shift()!;
      })(),
    );
    const joy = emotions.create({ name: "Joyful" });
    const space = emotions.create({ name: "Spacious" });
    emotions.close();
    const repo = new CheckInRepository(
      path,
      () => new Date("2026-12-08T10:12:00Z"),
      () => "check-1",
    );
    const saved = repo.create({
      occurredAt: "2026-12-01T08:30:00-08:00",
      source: "spontaneous",
      note: "Morning",
      contextTags: ["home"],
      selections: [
        { emotionId: joy.id, intensity: 0 },
        { emotionId: space.id, intensity: null },
      ],
    });
    repo.close();
    const restarted = new CheckInRepository(path);
    expect(restarted.get(saved.id)).toEqual(saved);
    restarted.close();
  });
  it.each([-1, 5, 1.5, true])(
    "rejects invalid intensity %s without a partial write",
    (intensity) => {
      const path = database();
      const emotions = new EmotionRepository(path, undefined, () => "joy");
      emotions.create({ name: "Joyful" });
      emotions.close();
      const repo = new CheckInRepository(path, undefined, () => "check");
      expect(() =>
        repo.create({
          occurredAt: "2026-12-01T00:00:00Z",
          source: "spontaneous",
          selections: [{ emotionId: "joy", intensity }],
        }),
      ).toThrow(ValidationError);
      expect(() => repo.get("check")).toThrow(NotFoundError);
      repo.close();
    },
  );
  it("rejects empty, duplicate, unknown and archived selections atomically", () => {
    const path = database();
    const emotions = new EmotionRepository(path, undefined, () => "joy");
    const joy = emotions.create({ name: "Joyful" });
    emotions.archive(joy.id);
    emotions.close();
    const repo = new CheckInRepository(path);
    const base = { occurredAt: "2026-12-01T00:00:00Z", source: "spontaneous" };
    expect(() => repo.create({ ...base, selections: [] })).toThrow(
      ValidationError,
    );
    expect(() =>
      repo.create({ ...base, selections: [{ emotionId: "missing" }] }),
    ).toThrow(NotFoundError);
    expect(() =>
      repo.create({
        ...base,
        selections: [{ emotionId: "joy" }, { emotionId: "joy" }],
      }),
    ).toThrow(ValidationError);
    expect(() =>
      repo.create({ ...base, selections: [{ emotionId: "joy" }] }),
    ).toThrow("Archived emotions");
    repo.close();
  });
  it("deletes selections with the check-in", () => {
    const path = database();
    const emotions = new EmotionRepository(path, undefined, () => "joy");
    emotions.create({ name: "Joyful" });
    emotions.close();
    const repo = new CheckInRepository(path, undefined, () => "check");
    repo.create({
      occurredAt: "2026-12-01T00:00:00Z",
      source: "spontaneous",
      selections: [{ emotionId: "joy" }],
    });
    repo.delete("check");
    expect(() => repo.get("check")).toThrow(NotFoundError);
    expect(() => repo.delete("check")).toThrow(NotFoundError);
    repo.close();
  });
  it("lists newest-first and applies all supported filters", () => {
    const path = database();
    const emotions = new EmotionRepository(path, undefined, () => "joy");
    emotions.create({ name: "Joyful" });
    emotions.close();
    const ids = ["older", "newer"];
    const repo = new CheckInRepository(path, undefined, () => ids.shift()!);
    repo.create({
      occurredAt: "2026-12-01T00:00:00Z",
      source: "spontaneous",
      contextTags: ["home"],
      selections: [{ emotionId: "joy" }],
    });
    repo.create({
      occurredAt: "2026-12-02T00:00:00Z",
      source: "spontaneous",
      contextTags: ["work"],
      selections: [{ emotionId: "joy" }],
    });
    expect(repo.list().map(({ id }) => id)).toEqual(["newer", "older"]);
    expect(repo.list({ source: "reminder" })).toEqual([]);
    expect(repo.list({ emotionIds: ["missing"] })).toEqual([]);
    expect(repo.list({ contextTags: ["missing"] })).toEqual([]);
    expect(repo.list({ start: "2026-12-03T00:00:00Z" })).toEqual([]);
    expect(repo.list({ end: "2026-12-01T00:00:00Z" })).toEqual([]);
    expect(
      repo
        .list({
          start: "2026-12-01T00:00:00Z",
          end: "2026-12-02T00:00:00Z",
          source: "spontaneous",
          emotionIds: ["joy"],
          contextTags: ["home"],
        })
        .map(({ id }) => id),
    ).toEqual(["older"]);
    expect(() => repo.list({ start: "2026-02-30T00:00:00Z" })).toThrow(
      "start must be an ISO date-time.",
    );
    expect(() => repo.list({ end: "2026-12-01T00:00:00" })).toThrow(
      "end must be an ISO date-time.",
    );
    repo.close();
  });
});

describe("check-in validation", () => {
  const valid = {
    occurredAt: "2026-12-01T00:00:00Z",
    source: "spontaneous",
    selections: [{ emotionId: "joy" }],
  };
  it.each([
    null,
    [],
    { ...valid, unknown: true },
    { ...valid, occurredAt: "nope" },
    { ...valid, occurredAt: "2026-02-30T00:00:00Z" },
    { ...valid, occurredAt: "12" },
    { ...valid, "": true },
    { ...valid, source: "other" },
    { ...valid, source: "reminder" },
    { ...valid, reminderOccurrenceId: "occurrence" },
    { ...valid, contextTags: "home" },
    { ...valid, contextTags: ["home", "home"] },
    { ...valid, selections: [null] },
    { ...valid, selections: [{ emotionId: "joy", unknown: true }] },
    { ...valid, selections: [{ emotionId: "" }] },
    { ...valid, note: "bad\0note" },
  ])("rejects malformed input %#", (input) =>
    expect(() => parseCheckIn(input)).toThrow(ValidationError),
  );
  it("accepts a reminder and normalizes optional values", () => {
    expect(
      parseCheckIn({
        occurredAt: "2026-12-01T00:00:00-08:00",
        source: "reminder",
        reminderOccurrenceId: " occurrence ",
        note: null,
        contextTags: [" home "],
        selections: [{ emotionId: " joy ", intensity: 4 }],
      }),
    ).toEqual({
      occurredAt: "2026-12-01T08:00:00.000Z",
      source: "reminder",
      reminderOccurrenceId: "occurrence",
      note: null,
      contextTags: ["home"],
      selections: [{ emotionId: "joy", intensity: 4 }],
    });
  });
});
