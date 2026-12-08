/**
 * Tests for mood-goblin main entry point
 */

describe("main", () => {
  it("should run without error", async () => {
    await expect(import("../src/index")).resolves.toBeDefined();
  });
});
import { describe, expect, it } from "vitest";
