import { describe, expect, it } from "vitest";

import {
  ValidationError,
  canonicalEmotionName,
  parseCreateEmotion,
  parseUpdateEmotion,
} from "../src/domain/emotion.js";

describe("emotion input validation", () => {
  it("normalizes a valid create input without inventing private values", () => {
    expect(
      parseCreateEmotion({
        name: "  Creatively Alive ",
        aliases: [" Creative "],
      }),
    ).toEqual({
      name: "Creatively Alive",
      description: null,
      color: null,
      icon: null,
      aliases: ["Creative"],
    });
  });

  it.each([{}, { name: "  " }, { name: true }])(
    "rejects an invalid name: %o",
    (input) => {
      expect(() => parseCreateEmotion(input)).toThrow(ValidationError);
    },
  );

  it("rejects unknown fields", () => {
    expect(() =>
      parseCreateEmotion({ name: "Joyful", interpretation: "positive" }),
    ).toThrow("Unknown field: interpretation.");
  });

  it("rejects duplicate aliases after canonicalization", () => {
    expect(() =>
      parseCreateEmotion({ name: "Joyful", aliases: ["Glad", " glad "] }),
    ).toThrow("Aliases must be unique");
  });

  it.each([null, [], "joyful"])("rejects non-object input: %o", (input) => {
    expect(() => parseCreateEmotion(input)).toThrow("Expected an object");
  });

  it.each(["joyful", ["valid", 2]])(
    "rejects malformed aliases: %o",
    (input) => {
      expect(() =>
        parseCreateEmotion({ name: "Joyful", aliases: input }),
      ).toThrow("Aliases must be an array of strings");
    },
  );

  it("normalizes every optional string and drops empty aliases", () => {
    expect(
      parseCreateEmotion({
        name: "Joyful",
        description: "  bright ",
        color: "  ",
        icon: " sun ",
        aliases: ["", " glad "],
      }),
    ).toMatchObject({
      description: "bright",
      color: null,
      icon: "sun",
      aliases: ["glad"],
    });
  });

  it("rejects invalid nullable strings", () => {
    expect(() => parseCreateEmotion({ name: "Joyful", color: false })).toThrow(
      "color must be a string or null",
    );
  });

  it.each([
    { name: "Joy\0ful" },
    { name: "Joyful", description: "bright\0quiet" },
    { name: "Joyful", color: "blue\0green" },
    { name: "Joyful", icon: "sun\0moon" },
    { name: "Joyful", aliases: ["glad\0calm"] },
  ])("rejects embedded NUL characters: %o", (input) => {
    expect(() => parseCreateEmotion(input)).toThrow("NUL character");
  });

  it("rejects embedded NUL characters in patches", () => {
    expect(() => parseUpdateEmotion({ description: "hello\0world" })).toThrow(
      "NUL character",
    );
  });

  it("distinguishes omitted fields from explicit null in patches", () => {
    expect(parseUpdateEmotion({ description: null, active: false })).toEqual({
      description: null,
      active: false,
    });
  });

  it("rejects empty and malformed patches", () => {
    expect(() => parseUpdateEmotion({})).toThrow("at least one field");
    expect(() => parseUpdateEmotion({ active: 0 })).toThrow(
      "active must be a boolean",
    );
  });

  it("validates and normalizes all patch fields", () => {
    expect(
      parseUpdateEmotion({
        name: " Connected ",
        color: " purple ",
        icon: null,
        aliases: [" close "],
      }),
    ).toEqual({
      name: "Connected",
      color: "purple",
      icon: null,
      aliases: ["close"],
    });
  });

  it("canonicalizes names for storage uniqueness checks", () => {
    expect(canonicalEmotionName("  ANXIOUS  ")).toBe("anxious");
  });
});
