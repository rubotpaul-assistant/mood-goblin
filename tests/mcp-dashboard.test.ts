import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { DASHBOARD_LINK } from "../src/domain/dashboard.js";
import {
  DASHBOARD_MIME_TYPE,
  DASHBOARD_URI,
  readDashboardPage,
} from "../src/mcp/dashboard.js";
import { createMoodMcpServer } from "../src/mcp/server.js";
import { CheckInRepository } from "../src/persistence/check-in-repository.js";
import { EmotionRepository } from "../src/persistence/emotion-repository.js";

// The page is built in Geoffe-Ga/geoffe-gallinger (workshop-dashboard/). Copy a
// new build here and update this hash together; don't edit the copy.
const PAGE_SHA256 =
  "9fae018929c341a2fabf4a02f284f8ec6d40305fc9ad82144b97863f2daad4fa";
const NOW = new Date("2026-12-23T12:00:00Z");

describe("dashboard MCP tool", () => {
  const cleanup: Array<() => unknown> = [];
  afterEach(async () => {
    for (const close of cleanup.reverse()) await close();
    cleanup.length = 0;
  });

  async function connect() {
    const directory = mkdtempSync(join(tmpdir(), "mood-mcp-dashboard-"));
    cleanup.push(() => rmSync(directory, { recursive: true }));
    const path = join(directory, "mood.sqlite");
    const emotions = new EmotionRepository(path);
    cleanup.push(() => emotions.close());
    const checkIns = new CheckInRepository(path);
    const observer = new DatabaseSync(path);
    cleanup.push(() => observer.close());
    const server = createMoodMcpServer(
      emotions,
      checkIns,
      undefined,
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
    const show = () =>
      client.callTool({ name: "mood_show_dashboard", arguments: {} });
    return { checkIns, client, emotions, observer, show };
  }

  it("ships an unedited copy of the page every goblin shares", async () => {
    const page = await readDashboardPage();
    expect(createHash("sha256").update(page).digest("hex")).toBe(PAGE_SHA256);
  });

  // A folder that COPY makes gets the same --chmod as the file, and one without
  // its execute bit can't be entered. See docs/rca.
  it("is copied into a folder the service may open", () => {
    const dockerfile = readFileSync("Dockerfile", "utf8");
    const copies = dockerfile
      .split("\n")
      .filter((line) => /^COPY .*goblin-dashboard\.html /.test(line));

    expect(copies).toHaveLength(1);
    expect(copies[0]).not.toContain("--chmod");
  });

  it("leads a chat from the tool to its page", async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    const tool = tools.find(({ name }) => name === "mood_show_dashboard")!;
    expect(tool.title).toBe("Show the dashboard");
    expect(tool.annotations?.readOnlyHint).toBe(true);
    expect(tool.inputSchema.required ?? []).toEqual([]);
    expect(tool._meta).toEqual({ ui: { resourceUri: DASHBOARD_URI } });
    expect(tool.description).toContain("Wait for a yes");
    expect(client.getInstructions()).toContain("mood_show_dashboard");

    const { resources } = await client.listResources();
    expect(resources).toMatchObject([
      { uri: DASHBOARD_URI, mimeType: DASHBOARD_MIME_TYPE },
    ]);
    const { contents } = await client.readResource({ uri: DASHBOARD_URI });
    expect(contents).toEqual([
      {
        uri: "ui://mood-goblin/dashboard.html",
        mimeType: "text/html;profile=mcp-app",
        text: await readDashboardPage(),
        _meta: { ui: { prefersBorder: false } },
      },
    ]);
  });

  it("counts the week, archived feelings included, and keeps notes out", async () => {
    const { checkIns, emotions, observer, show } = await connect();
    const furious = emotions.create({ name: "Furious" });
    const wobbly = emotions.create({
      name: "Wobbly",
      aliases: ["Nervous"],
      description: "a made-up private description",
    });
    const record = (occurredAt: string, ...ids: string[]) =>
      checkIns.create({
        occurredAt,
        source: "spontaneous",
        note: "a made-up private note",
        contextTags: ["made-up-tag"],
        selections: ids.map((emotionId) => ({ emotionId, intensity: 3 })),
      });
    record("2026-12-16T11:59:59Z", furious.id);
    record("2026-12-16T12:00:00Z", furious.id);
    record("2026-12-23T11:00:00Z", furious.id, wobbly.id);
    record("2026-12-23T12:00:01Z", furious.id);
    emotions.archive(wobbly.id);
    const version = () => observer.prepare("PRAGMA data_version").get();
    const before = version();

    const result = await show();

    expect(version()).toEqual(before);
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      goblin: "mood",
      main: { value: "2", label: "check-ins" },
      wheel: [
        { name: "Afraid", count: 1, shades: [{ name: "Wobbly", count: 1 }] },
        { name: "Angry", count: 2, shades: [{ name: "Furious", count: 2 }] },
      ],
    });
    expect(result.content).toEqual([
      {
        type: "text",
        text: `2 check-ins in the last seven days: Angry 2, Afraid 1. Dashboard: ${DASHBOARD_LINK}`,
      },
    ]);
    expect(JSON.stringify(result)).not.toMatch(
      /made-up|note|intensity|average|missing/i,
    );
  });

  it("shows an empty account and reports a store it cannot read", async () => {
    const { checkIns, show } = await connect();
    expect((await show()).structuredContent).toMatchObject({
      empty: true,
      main: null,
    });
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
