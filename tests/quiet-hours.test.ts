import { describe, expect, it } from "vitest";
import { isQuietLocalTime } from "../src/reminders/quiet-hours.js";

describe("isQuietLocalTime", () => {
  it("uses half-open daytime boundaries", () => {
    const quiet = { start: "09:00", end: "17:00" };
    expect(isQuietLocalTime("08:59", quiet)).toBe(false);
    expect(isQuietLocalTime("09:00", quiet)).toBe(true);
    expect(isQuietLocalTime("16:59", quiet)).toBe(true);
    expect(isQuietLocalTime("17:00", quiet)).toBe(false);
  });

  it("handles overnight intervals", () => {
    const quiet = { start: "22:00", end: "07:00" };
    expect(isQuietLocalTime("21:59", quiet)).toBe(false);
    expect(isQuietLocalTime("22:00", quiet)).toBe(true);
    expect(isQuietLocalTime("00:00", quiet)).toBe(true);
    expect(isQuietLocalTime("06:59", quiet)).toBe(true);
    expect(isQuietLocalTime("07:00", quiet)).toBe(false);
  });

  it("is disabled by null", () => {
    expect(isQuietLocalTime("00:00", null)).toBe(false);
  });
});
