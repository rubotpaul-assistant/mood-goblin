import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { EmotionRepository } from "../src/persistence/emotion-repository.js";
import { DataPortabilityService } from "../src/persistence/data-portability.js";
import { CheckInRepository } from "../src/persistence/check-in-repository.js";

describe("data portability", () => {
  it("exports JSON and CSV and deletes only after exact confirmation", () => {
    const root = mkdtempSync(join(tmpdir(), "mood-portability-"));
    const path = join(root, "mood.sqlite");
    const repository = new EmotionRepository(
      path,
      () => new Date("2026-01-01Z"),
      () => "e1",
    );
    repository.createIdempotent({ name: "Joyful" }, "create-joyful");
    repository.close();
    const checkIns = new CheckInRepository(path, undefined, () => "c1");
    checkIns.create({
      occurredAt: "2026-01-01T12:00:00Z",
      source: "spontaneous",
      selections: [{ emotionId: "e1", intensity: 3 }],
    });
    checkIns.close();
    const service = new DataPortabilityService(
      path,
      join(root, "exports"),
      () => new Date("2026-02-03T04:05:06Z"),
    );

    const json = service.export("json");
    expect(JSON.parse(readFileSync(json.artifact, "utf8"))).toMatchObject({
      schemaVersion: 1,
      emotions: [{ id: "e1", name: "Joyful" }],
    });
    const csv = service.export("csv");
    expect(csv.artifact).not.toBe(dirname(json.artifact));
    expect(readdirSync(csv.artifact)).toContain("emotions.csv");
    expect(() => service.deleteAll("DELETE")).toThrow(/confirmation/u);
    expect(new EmotionRepository(path).list(true)).toHaveLength(1);

    expect(service.deleteAll("DELETE_ALL_USER_DATA")).toEqual({
      deleted: true,
      deletedAt: "2026-02-03T04:05:06.000Z",
    });
    const emptyRepository = new EmotionRepository(
      path,
      () => new Date("2026-02-03T04:05:07Z"),
      () => "e2",
    );
    expect(emptyRepository.list(true)).toEqual([]);
    expect(
      emptyRepository.createIdempotent({ name: "Joyful" }, "create-joyful"),
    ).toEqual({
      record: expect.objectContaining({ id: "e2", name: "Joyful" }),
      replayed: false,
    });
    emptyRepository.close();
  });
});
