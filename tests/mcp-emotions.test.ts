import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { createMoodMcpServer } from "../src/mcp/server.js";
import { EmotionRepository } from "../src/persistence/emotion-repository.js";

describe("emotion MCP tools", () => {
  const resources: Array<{ close(): void | Promise<void> }> = [];
  afterEach(async () => {
    for (const resource of resources.reverse()) await resource.close();
    resources.length = 0;
  });

  it("introduces itself with an icon Claude can use and titled tools", async () => {
    const repository = new EmotionRepository(":memory:");
    const server = createMoodMcpServer(repository);
    const client = new Client({ name: "test", version: "1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    resources.push(client, server, repository);
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const info = client.getServerVersion()!;
    expect(info.title).toBe("Mood Goblin");
    expect(info.description).toBeTruthy();
    expect(client.getInstructions()).toContain("Mood Goblin");
    // Claude's limits: one inline PNG, 64 to 128 px, under 10 KB, in a serverInfo
    // under about 16,000 characters.
    const [icon] = info.icons!;
    const png = Buffer.from(
      icon!.src.replace("data:image/png;base64,", ""),
      "base64",
    );
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([128, 128]);
    expect(png.length).toBeLessThan(10_000);
    expect(JSON.stringify(info).length).toBeLessThan(16_000);
    const { tools } = await client.listTools();
    expect(tools.filter((tool) => !tool.title)).toEqual([]);
  });

  it("discovers and calls the full emotion lifecycle over MCP transport", async () => {
    const repository = new EmotionRepository(":memory:");
    const server = createMoodMcpServer(repository);
    const client = new Client({ name: "test", version: "1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    resources.push(client, server, repository);
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const tools = await client.listTools();
    expect(tools.tools.map(({ name }) => name)).toEqual([
      "mood_list_emotions",
      "mood_create_emotion",
      "mood_update_emotion",
      "mood_archive_emotion",
    ]);
    const created = await client.callTool({
      name: "mood_create_emotion",
      arguments: {
        name: "Spacious",
        aliases: ["open"],
        idempotency_key: "create-spacious-1",
      },
    });
    expect(created.structuredContent).toMatchObject({
      ok: true,
      data: { name: "Spacious", active: true, replayed: false },
    });
    const id = (created.structuredContent as { data: { id: string } }).data.id;
    const updated = await client.callTool({
      name: "mood_update_emotion",
      arguments: { id, description: "Room to breathe" },
    });
    expect(updated.structuredContent).toMatchObject({
      ok: true,
      data: { description: "Room to breathe" },
    });
    await client.callTool({ name: "mood_archive_emotion", arguments: { id } });
    const active = await client.callTool({
      name: "mood_list_emotions",
      arguments: {},
    });
    expect(active.structuredContent).toEqual({
      ok: true,
      data: { items: [], next_cursor: null },
    });
  });

  it("returns structured domain failures", async () => {
    const repository = new EmotionRepository(":memory:");
    const server = createMoodMcpServer(repository);
    const client = new Client({ name: "test", version: "1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    resources.push(client, server, repository);
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);
    const result = await client.callTool({
      name: "mood_archive_emotion",
      arguments: { id: "missing" },
    });
    expect(result).toMatchObject({
      isError: true,
      structuredContent: { ok: false, error: { code: "NOT_FOUND" } },
    });

    await client.callTool({
      name: "mood_create_emotion",
      arguments: { name: "Calm", idempotency_key: "create-calm-1" },
    });
    const conflict = await client.callTool({
      name: "mood_create_emotion",
      arguments: { name: " calm ", idempotency_key: "create-calm-2" },
    });
    expect(conflict).toMatchObject({
      isError: true,
      structuredContent: { ok: false, error: { code: "CONFLICT" } },
    });
    const invalidCursor = await client.callTool({
      name: "mood_list_emotions",
      arguments: { cursor: "missing" },
    });
    expect(invalidCursor).toMatchObject({
      isError: true,
      structuredContent: { ok: false, error: { code: "VALIDATION_ERROR" } },
    });
  });

  it("rejects unknown create and update arguments without applying changes", async () => {
    const repository = new EmotionRepository(":memory:");
    const existing = repository.create({ name: "Calm" });
    const server = createMoodMcpServer(repository);
    const client = new Client({ name: "test", version: "1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    resources.push(client, server, repository);
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const createResult = await client.callTool({
      name: "mood_create_emotion",
      arguments: {
        name: "Spacious",
        colour: "blue",
        idempotency_key: "create-spacious-1",
      },
    });
    expect(createResult.isError).toBe(true);
    expect(repository.list()).toEqual([existing]);

    const updateResult = await client.callTool({
      name: "mood_update_emotion",
      arguments: { id: existing.id, description: "changed", colour: "blue" },
    });
    expect(updateResult.isError).toBe(true);
    expect(repository.list()).toEqual([existing]);
  });

  it("replays creates by caller-provided idempotency key", async () => {
    const repository = new EmotionRepository(":memory:");
    const server = createMoodMcpServer(repository);
    const client = new Client({ name: "test", version: "1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    resources.push(client, server, repository);
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const request = {
      name: "mood_create_emotion",
      arguments: { name: "Steady", idempotency_key: "create-steady-1" },
    };
    const first = await client.callTool(request);
    const replay = await client.callTool(request);
    expect(first.structuredContent).toMatchObject({
      ok: true,
      data: { name: "Steady", replayed: false },
    });
    expect(replay.structuredContent).toMatchObject({
      ok: true,
      data: { name: "Steady", replayed: true },
    });
    expect((replay.structuredContent as { data: { id: string } }).data.id).toBe(
      (first.structuredContent as { data: { id: string } }).data.id,
    );
    expect(repository.list()).toHaveLength(1);

    const conflict = await client.callTool({
      name: "mood_create_emotion",
      arguments: { name: "Different", idempotency_key: "create-steady-1" },
    });
    expect(conflict).toMatchObject({
      isError: true,
      structuredContent: { ok: false, error: { code: "CONFLICT" } },
    });
  });

  it("paginates deterministically with opaque cursors", async () => {
    const repository = new EmotionRepository(":memory:");
    repository.create({ name: "Calm" });
    repository.create({ name: "Spacious" });
    const server = createMoodMcpServer(repository);
    const client = new Client({ name: "test", version: "1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    resources.push(client, server, repository);
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);
    const first = await client.callTool({
      name: "mood_list_emotions",
      arguments: { limit: 1 },
    });
    const firstData = first.structuredContent as {
      data: { items: Array<{ name: string }>; next_cursor: string };
    };
    expect(firstData.data.items[0]?.name).toBe("Calm");
    const second = await client.callTool({
      name: "mood_list_emotions",
      arguments: { limit: 1, cursor: firstData.data.next_cursor },
    });
    expect(second.structuredContent).toMatchObject({
      ok: true,
      data: { items: [{ name: "Spacious" }], next_cursor: null },
    });
  });
});
