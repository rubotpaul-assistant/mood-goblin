import { describe, expect, it } from "vitest";
import { canonicalEmotionName } from "../src/domain/emotion.js";
import {
  FEELING_WORDS,
  primaryFeeling,
  WHEEL_ORDER,
} from "../src/domain/primary-feeling.js";

describe("primary feelings", () => {
  const entries = Object.entries(FEELING_WORDS);

  it("keeps the wheel in its fixed order", () => {
    expect(WHEEL_ORDER).toEqual([
      "Happy",
      "Calm",
      "Surprised",
      "Afraid",
      "Angry",
      "Sad",
      "Tired",
      "Other",
    ]);
  });

  it("lists each word once, in the form it is looked up by", () => {
    const words = entries.flatMap(([, listed]) => [...listed]);
    expect(words.filter((word, i) => words.indexOf(word) !== i)).toEqual([]);
    expect(words.map(canonicalEmotionName)).toEqual(words);
  });

  it.each(entries)("sorts every listed word under %s", (primary, words) => {
    expect(words).toContain(primary.toLowerCase());
    for (const word of words) expect(primaryFeeling(word)).toBe(primary);
  });

  it.each([
    ["Frustration", "Angry"],
    ["Guilt", "Sad"],
    ["Worry", "Afraid"],
    ["Relief", "Calm"],
    ["Gratitude", "Happy"],
    ["Confusion", "Surprised"],
    ["Exhaustion", "Tired"],
  ])("knows the noun %s too", (word, primary) => {
    expect(primaryFeeling(word)).toBe(primary);
  });

  it("ignores case and outer spaces", () => {
    expect(primaryFeeling("  FuRiOuS ")).toBe("Angry");
  });

  it("tries the word itself before its aliases, and aliases in order", () => {
    expect(primaryFeeling("Hopeful", ["sad"])).toBe("Happy");
    expect(primaryFeeling("Wobbly", ["odd", "Nervous", "sad"])).toBe("Afraid");
  });

  it.each(["Spacious", "", "constructor", "__proto__", "Other"])(
    "puts %j under Other",
    (word) => {
      expect(primaryFeeling(word)).toBe("Other");
    },
  );
});
