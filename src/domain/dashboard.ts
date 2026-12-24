import type { CheckIn } from "./check-in.js";
import { canonicalEmotionName, type Emotion } from "./emotion.js";
import {
  primaryFeeling,
  WHEEL_ORDER,
  type PrimaryFeeling,
} from "./primary-feeling.js";

export const DASHBOARD_LINK =
  "https://geoffe-gallinger.com/workshop/mood-goblin/dashboard/";
const DAYS = 7;
const LONGEST_NAME = 24;

/** The parts of a check-in the dashboard may see: never its note or tags. */
export interface DashboardCheckIn {
  readonly selections: readonly Pick<
    CheckIn["selections"][number],
    "emotionId" | "emotionName"
  >[];
}
export interface FeelingCount {
  readonly name: string;
  readonly count: number;
}
export interface PrimaryCount extends FeelingCount {
  readonly shades: readonly FeelingCount[];
}
/** What goblin-dashboard.html draws. A type, so it fits structuredContent. */
export type MoodDashboard = {
  readonly version: 1;
  readonly goblin: "mood";
  readonly empty: boolean;
  readonly main: { readonly value: string; readonly label: string } | null;
  readonly line: string;
  readonly bubbles: readonly {
    readonly glyph: string;
    readonly value: string;
    readonly label: string;
  }[];
  readonly action: { readonly label: string; readonly say: string };
  readonly link: string;
  readonly wheel: readonly PrimaryCount[];
};

/** The seven days ending now, with an inclusive start and exclusive end. */
export function dashboardRange(now: Date): { start: string; end: string } {
  return {
    start: new Date(now.valueOf() - DAYS * 86_400_000).toISOString(),
    end: now.toISOString(),
  };
}

const display = (count: number): string => count.toLocaleString("en-US");
const counted = (count: number, one: string, many: string): string =>
  `${display(count)} ${count === 1 ? one : many}`;
/** Keeps an unusually long name inside its bubble. */
const shorten = (name: string): string => {
  const letters = [...name];
  return letters.length <= LONGEST_NAME
    ? name
    : `${letters
        .slice(0, LONGEST_NAME - 1)
        .join("")
        .trimEnd()}…`;
};
const mostFirst = (left: FeelingCount, right: FeelingCount): number =>
  right.count - left.count || left.name.localeCompare(right.name, "en-US");

/** Groups check-ins into primary feelings and their shades, in wheel order. */
export function countPrimaries(
  checkIns: readonly DashboardCheckIn[],
  emotions: readonly Pick<Emotion, "id" | "name" | "aliases">[],
): PrimaryCount[] {
  // After a rename the current name still helps to group older check-ins.
  const otherNames = new Map(
    emotions.map((item) => [item.id, [...item.aliases, item.name]]),
  );
  const groups = new Map<PrimaryFeeling, Map<string, FeelingCount>>();
  for (const { emotionId, emotionName } of checkIns.flatMap(
    (checkIn) => checkIn.selections,
  )) {
    const primary = primaryFeeling(emotionName, otherNames.get(emotionId));
    const shades = groups.get(primary) ?? new Map<string, FeelingCount>();
    const key = canonicalEmotionName(emotionName);
    const shade = shades.get(key) ?? { name: emotionName, count: 0 };
    shades.set(key, { ...shade, count: shade.count + 1 });
    groups.set(primary, shades);
  }
  return WHEEL_ORDER.flatMap((name) => {
    const shades = [...(groups.get(name)?.values() ?? [])].sort(mostFirst);
    if (shades.length === 0) return [];
    return [
      {
        name,
        count: shades.reduce((sum, shade) => sum + shade.count, 0),
        shades: shades.map((shade) => ({
          name: shorten(shade.name),
          count: shade.count,
        })),
      },
    ];
  });
}

/**
 * Counts the check-ins it is given, grouped by feeling, for the card to draw.
 *
 * `emotions` supplies aliases and current names, so pass archived ones too. Shades keep the name
 * saved with each check-in. Nothing here interprets the counts.
 */
export function moodDashboard(
  checkIns: readonly DashboardCheckIn[],
  emotions: readonly Pick<Emotion, "id" | "name" | "aliases">[],
): MoodDashboard {
  const total = checkIns.length;
  const wheel = countPrimaries(checkIns, emotions);
  // Array sorting is stable, so ties stay in wheel order.
  const top = [...wheel].sort((a, b) => b.count - a.count).slice(0, 3);
  return {
    version: 1,
    goblin: "mood",
    empty: total === 0,
    main:
      total === 0
        ? null
        : {
            value: display(total),
            label: total === 1 ? "check-in" : "check-ins",
          },
    line:
      total === 0
        ? "No check-ins this week yet"
        : "This week, in your own words",
    bubbles: top.map(({ name, count }) => ({
      glyph: name.toLowerCase(),
      value: counted(count, "time", "times"),
      label: name,
    })),
    action: { label: "Check in", say: "I'd like to check in." },
    link: DASHBOARD_LINK,
    wheel,
  };
}

/** Says the same in one line, for a chat that can't draw the card. */
export function dashboardSummary(dashboard: MoodDashboard): string {
  const { main, line, bubbles, wheel, link } = dashboard;
  if (main === null) return `${line}. Dashboard: ${link}`;
  const feelings = bubbles.map(({ label }) => {
    const count = wheel.find(({ name }) => name === label)?.count ?? 0;
    return `${label} ${display(count)}`;
  });
  return `${main.value} ${main.label} in the last seven days: ${feelings.join(", ")}. Dashboard: ${link}`;
}
