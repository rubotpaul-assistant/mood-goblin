import { canonicalEmotionName } from "./emotion.js";

/**
 * Everyday English words under each primary feeling, in wheel order.
 *
 * This only sorts words so a card can group them. It says nothing about the
 * person who chose them, and a word it doesn't know goes under "Other".
 */
export const FEELING_WORDS = {
  Happy: [
    "happy",
    "happiness",
    "hopeful",
    "proud",
    "grateful",
    "thankful",
    "excited",
    "joy",
    "joyful",
    "content",
    "cheerful",
    "delighted",
    "playful",
    "loved",
    "loving",
    "optimistic",
    "inspired",
    "confident",
    "amused",
    "elated",
    "thrilled",
    "glad",
    "good",
  ],
  Calm: [
    "calm",
    "calmness",
    "peaceful",
    "settled",
    "relaxed",
    "relieved",
    "grounded",
    "safe",
    "serene",
    "centered",
    "at ease",
    "steady",
    "rested",
    "quiet",
    "comfortable",
    "balanced",
    "patient",
    "present",
    "secure",
    "tranquil",
  ],
  Surprised: [
    "surprised",
    "surprise",
    "confused",
    "amazed",
    "astonished",
    "startled",
    "curious",
    "shocked",
    "stunned",
    "puzzled",
    "perplexed",
    "bewildered",
    "awe",
    "awed",
    "speechless",
    "intrigued",
  ],
  Afraid: [
    "afraid",
    "fear",
    "fearful",
    "anxious",
    "anxiety",
    "worried",
    "nervous",
    "scared",
    "frightened",
    "terrified",
    "overwhelmed",
    "insecure",
    "stressed",
    "uneasy",
    "tense",
    "panicked",
    "apprehensive",
    "vulnerable",
    "on edge",
    "dread",
    "restless",
    "unsure",
  ],
  Angry: [
    "angry",
    "anger",
    "frustrated",
    "furious",
    "irritated",
    "irritable",
    "annoyed",
    "resentful",
    "jealous",
    "envious",
    "bitter",
    "mad",
    "enraged",
    "outraged",
    "grumpy",
    "cranky",
    "impatient",
    "agitated",
    "hostile",
    "offended",
    "disgusted",
  ],
  Sad: [
    "sad",
    "sadness",
    "lonely",
    "disappointed",
    "grieving",
    "grief",
    "hurt",
    "ashamed",
    "guilty",
    "down",
    "blue",
    "gloomy",
    "heartbroken",
    "discouraged",
    "hopeless",
    "regretful",
    "embarrassed",
    "rejected",
    "homesick",
    "melancholy",
    "unhappy",
    "tearful",
  ],
  Tired: [
    "tired",
    "tiredness",
    "drained",
    "sleepy",
    "bored",
    "numb",
    "burned out",
    "burnt out",
    "sick",
    "exhausted",
    "weary",
    "fatigued",
    "sluggish",
    "worn out",
    "depleted",
    "listless",
    "foggy",
    "apathetic",
    "drowsy",
    "unwell",
  ],
} as const;

export type PrimaryFeeling = keyof typeof FEELING_WORDS | "Other";

const primaries = Object.keys(FEELING_WORDS) as (keyof typeof FEELING_WORDS)[];

/** The fixed order of the wheel. */
export const WHEEL_ORDER: readonly PrimaryFeeling[] = [...primaries, "Other"];

const primaryByWord: ReadonlyMap<string, PrimaryFeeling> = new Map(
  primaries.flatMap((primary) =>
    FEELING_WORDS[primary].map((word): [string, PrimaryFeeling] => [
      word,
      primary,
    ]),
  ),
);

/** Sorts a word under a primary by the word itself, then by its aliases. */
export function primaryFeeling(
  name: string,
  aliases: readonly string[] = [],
): PrimaryFeeling {
  for (const word of [name, ...aliases]) {
    const primary = primaryByWord.get(canonicalEmotionName(word));
    if (primary !== undefined) return primary;
  }
  return "Other";
}
