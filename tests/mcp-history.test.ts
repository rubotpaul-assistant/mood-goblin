import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import type { MoodDashboard } from "../src/domain/dashboard.js";
import type { MoodHistory } from "../src/domain/history.js";
import { createMoodMcpServer } from "../src/mcp/server.js";
import { CheckInRepository } from "../src/persistence/check-in-repository.js";
import { EmotionRepository } from "../src/persistence/emotion-repository.js";
import { ReminderRepository } from "../src/persistence/reminder-repository.js";

const NOW = new Date("2026-12-23T12:00:00Z");
const DAY = 86_400_000;
const daysAgo = (days: number, ms = 0): string =>
  new Date(NOW.valueOf() - days * DAY + ms).toISOString();

describe("history MCP tool", () => {
  const cleanup: Array<() => unknown> = [];
  afterEach(async () => {
    for (const close of cleanup.reverse()) await close();
    cleanup.length = 0;
  });

  async function connect() {
    const directory = mkdtempSync(join(tmpdir(), "mood-mcp-history-"));
    cleanup.push(() => rmSync(directory, { recursive: true }));
    const path = join(directory, "mood.sqlite");
    const emotions = new EmotionRepository(path);
    cleanup.push(() => emotions.close());
    const checkIns = new CheckInRepository(path);
    const reminders = new ReminderRepository(path);
    cleanup.push(() => reminders.close());
    const observer = new DatabaseSync(path);
    cleanup.push(() => observer.close());
    const server = createMoodMcpServer(
      emotions,
      checkIns,
      reminders,
      () => NOW,
    );
    const client = new Client({ name: "test", version: "1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    cleanup.push(
      () => server.close(),
      () => client.close(),
    );
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);
    /** Records a check-in with every private field filled in. */
    const record = (occurredAt: string, ...ids: string[]) =>
      checkIns.create({
        occurredAt,
        source: "spontaneous",
        note: "a made-up private note",
        contextTags: ["made-up-tag"],
        selections: ids.map((emotionId) => ({ emotionId, intensity: 3 })),
      });
    const show = (name = "mood_show_history", args = {}) =>
      client.callTool({ name, arguments: args });
    const weeks = async () =>
      ((await show()).structuredContent as MoodHistory).weeks;
    return {
      checkIns,
      client,
      emotions,
      observer,
      record,
      reminders,
      show,
      weeks,
    };
  }

  it("is a read tool that only the page is offered", async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    const tool = tools.find(({ name }) => name === "mood_show_history")!;
    expect(tool.title).toBe("Show the history");
    expect(tool.annotations?.readOnlyHint).toBe(true);
    expect(tool.inputSchema.properties).toEqual({});
    expect(tool._meta).toEqual({ ui: { visibility: ["app"] } });
    expect(client.getInstructions()).not.toContain("mood_show_history");
  });

  it("can be called with a read-only grant, like every read tool", async () => {
    const { client } = await connect();
    const dockerfile = readFileSync("Dockerfile", "utf8");
    const allowed = /WORKSHOP_READ_TOOLS=(\S+)/.exec(dockerfile)![1]!;
    const { tools } = await client.listTools();
    const readOnly = tools
      .filter((tool) => tool.annotations?.readOnlyHint)
      .map(({ name }) => name);
    expect(allowed.split(",").sort()).toEqual(readOnly.sort());
    expect(readOnly).toContain("mood_show_history");
  });

  it("returns twelve weeks back to back, all empty for a new account", async () => {
    const { show, weeks } = await connect();
    const result = await show();
    expect(result.isError).toBeFalsy();
    expect(result.content).toEqual([
      { type: "text", text: "History for the dashboard page." },
    ]);
    expect(result.structuredContent).toMatchObject({
      version: 1,
      goblin: "mood",
      kind: "weeks",
    });
    expect(await weeks()).toEqual(
      Array.from({ length: 12 }, (_, back) => ({
        start: daysAgo(7 * back + 7),
        end: daysAgo(7 * back),
        checkins: 0,
        wheel: [],
      })),
    );
  });

  it("draws each week like the dashboard, with empty weeks between", async () => {
    const { emotions, record, show, weeks } = await connect();
    const furious = emotions.create({ name: "Furious" });
    const wobbly = emotions.create({ name: "Wobbly", aliases: ["Nervous"] });
    const long = emotions.create({ name: "🌊".repeat(40) });
    record(daysAgo(1), furious.id, wobbly.id);
    record(daysAgo(2), furious.id);
    record(daysAgo(15), wobbly.id, long.id);
    emotions.archive(wobbly.id);

    const [first, second, third, ...rest] = await weeks();

    const dashboard = (await show("mood_show_dashboard"))
      .structuredContent as MoodDashboard;
    expect(first!.wheel).toEqual(dashboard.wheel);
    expect(first!.checkins).toBe(Number(dashboard.main!.value));
    expect(first).toMatchObject({
      checkins: 2,
      wheel: [
        { name: "Afraid", count: 1, shades: [{ name: "Wobbly", count: 1 }] },
        { name: "Angry", count: 2, shades: [{ name: "Furious", count: 2 }] },
      ],
    });
    expect(second).toMatchObject({ checkins: 0, wheel: [] });
    expect(third).toMatchObject({
      checkins: 1,
      wheel: [
        { name: "Afraid", count: 1, shades: [{ name: "Wobbly", count: 1 }] },
        {
          name: "Other",
          count: 1,
          shades: [{ name: `${"🌊".repeat(23)}…`, count: 1 }],
        },
      ],
    });
    expect(rest.map(({ checkins }) => checkins)).toEqual(Array(9).fill(0));
  });

  it("puts a check-in on a week's edge in one week only", async () => {
    const { emotions, record, show, weeks } = await connect();
    const calm = emotions.create({ name: "Calm" });
    record(daysAgo(0), calm.id); // Now itself is outside, as on the dashboard.
    record(daysAgo(0, -1), calm.id);
    record(daysAgo(7), calm.id);
    record(daysAgo(7, -1), calm.id);
    // The very start of the twelfth week, written with another offset.
    record("2026-09-30T05:00:00-07:00", calm.id);
    record(daysAgo(84, -1), calm.id);
    const counts = (await weeks()).map(({ checkins }) => checkins);
    expect(counts).toEqual([2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    const summary = await show("mood_summarize_range", {
      start: daysAgo(84),
      end: daysAgo(0),
      timezone: "UTC",
    });
    expect(summary.structuredContent).toMatchObject({
      data: { checkInCount: counts.reduce((sum, count) => sum + count, 0) },
    });
  });

  it("leaves out everything private and changes nothing", async () => {
    const { emotions, observer, record, reminders, show } = await connect();
    const furious = emotions.create({
      name: "Furious",
      aliases: ["made-up alias"],
      description: "a made-up private description",
    });
    const reminder = reminders.create({
      name: "a made-up reminder",
      daysOfWeek: [1],
      localTime: "18:00",
      timezone: "UTC",
    });
    const saved = record(daysAgo(1), furious.id);
    const version = () => observer.prepare("PRAGMA data_version").get();
    const before = version();

    const result = await show();

    expect(version()).toEqual(before);
    const everything = JSON.stringify(result);
    expect(everything).toContain("Furious");
    expect(everything).not.toMatch(
      /made-up|note|tag|intensity|reminder|spontaneous|average|score/i,
    );
    for (const { id } of [furious, reminder, saved])
      expect(everything).not.toContain(id);
  });

  it("shows each account only its own weeks", async () => {
    const [mine, other] = [await connect(), await connect()];
    mine.record(daysAgo(1), mine.emotions.create({ name: "Calm" }).id);
    expect((await mine.weeks())[0]!.checkins).toBe(1);
    expect((await other.weeks())[0]).toMatchObject({ checkins: 0, wheel: [] });
  });

  it("reports a store it cannot read", async () => {
    const { checkIns, show } = await connect();
    checkIns.close();
    expect(await show()).toMatchObject({
      isError: true,
      structuredContent: {
        ok: false,
        error: { code: "INTEGRATION_UNAVAILABLE" },
      },
    });
  });
});
