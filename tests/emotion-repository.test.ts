import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ConflictError,
  EmotionRepository,
  NotFoundError,
} from "../src/persistence/emotion-repository.js";

const dirs: string[] = [];
afterEach(() =>
  dirs
    .splice(0)
    .forEach((path) => rmSync(path, { recursive: true, force: true })),
);
function path(): string {
  const dir = mkdtempSync(join(tmpdir(), "mood-"));
  dirs.push(dir);
  return join(dir, "mood.sqlite");
}

describe("EmotionRepository", () => {
  it("persists across restart", () => {
    const file = path();
    const repo = new EmotionRepository(
      file,
      () => new Date("2026-12-08T09:12:00Z"),
      () => "emotion-1",
    );
    const saved = repo.create({ name: " Spacious ", aliases: ["Open"] });
    repo.close();
    const restarted = new EmotionRepository(file);
    expect(restarted.get(saved.id)).toEqual(saved);
    restarted.close();
  });
  it("enforces canonical uniqueness without partial updates", () => {
    const repo = new EmotionRepository(path());
    const one = repo.create({ name: "Joyful" });
    const two = repo.create({ name: "Anxious" });
    expect(() => repo.create({ name: " JOYFUL " })).toThrow(ConflictError);
    expect(() => repo.update(one.id, { name: "Anxious" })).toThrow(
      ConflictError,
    );
    expect(repo.get(one.id)).toEqual(one);
    expect(repo.get(two.id)).toEqual(two);
    repo.close();
  });
  it("archives and lists deterministically", () => {
    const ids = ["b", "a"];
    const repo = new EmotionRepository(
      path(),
      () => new Date(),
      () => ids.shift()!,
    );
    const joyful = repo.create({ name: "Joyful" });
    const anxious = repo.create({ name: "Anxious" });
    expect(repo.list().map((x) => x.id)).toEqual([anxious.id, joyful.id]);
    expect(repo.archive(joyful.id).active).toBe(false);
    expect(repo.list()).toEqual([anxious]);
    expect(repo.list(true)).toHaveLength(2);
    repo.close();
  });
  it("rejects missing and invalid updates", () => {
    const repo = new EmotionRepository(path());
    expect(() => repo.get("missing")).toThrow(NotFoundError);
    const saved = repo.create({ name: "Connected" });
    expect(() => repo.update(saved.id, { unknown: true })).toThrow();
    expect(repo.get(saved.id)).toEqual(saved);
    repo.close();
  });
  it("atomically replays idempotent creates and rejects key reuse", () => {
    const file = path();
    const repo = new EmotionRepository(file);
    const first = repo.createIdempotent({ name: "Grounded" }, "action-1");
    const replay = repo.createIdempotent({ name: "Grounded" }, "action-1");
    expect(first.replayed).toBe(false);
    expect(replay).toEqual({ record: first.record, replayed: true });
    expect(repo.list()).toHaveLength(1);
    expect(() => repo.createIdempotent({ name: "Joyful" }, "action-1")).toThrow(
      ConflictError,
    );
    repo.close();

    const restarted = new EmotionRepository(file);
    expect(
      restarted.createIdempotent({ name: "Grounded" }, "action-1"),
    ).toEqual({ record: first.record, replayed: true });
    restarted.close();
  });
});
