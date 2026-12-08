import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { createMoodMcpServer } from "../src/mcp/server.js";
import { CheckInRepository } from "../src/persistence/check-in-repository.js";
import { EmotionRepository } from "../src/persistence/emotion-repository.js";

describe("check-in MCP tools", () => {
  const resources: Array<{ close(): void | Promise<void> }> = [];
  const directories: string[] = [];
  afterEach(async () => {
    for (const resource of resources.reverse()) await resource.close();
    for (const directory of directories) rmSync(directory, { recursive: true });
    resources.length = 0;
    directories.length = 0;
  });

  it("creates, retrieves, and deletes a check-in over MCP transport", async () => {
    const directory = mkdtempSync(join(tmpdir(), "mood-mcp-check-ins-"));
    directories.push(directory);
    const path = join(directory, "mood.sqlite");
    const emotions = new EmotionRepository(path);
    const emotion = emotions.create({ name: "Grounded" });
    const checkIns = new CheckInRepository(path);
    const server = createMoodMcpServer(emotions, checkIns);
    const client = new Client({ name: "test", version: "1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    resources.push(client, server, checkIns, emotions);
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    expect((await client.listTools()).tools.map(({ name }) => name)).toContain(
      "mood_create_check_in",
    );
    const created = await client.callTool({
      name: "mood_create_check_in",
      arguments: {
        occurredAt: "2026-12-01T12:00:00-08:00",
        source: "spontaneous",
        selections: [{ emotionId: emotion.id, intensity: 0 }],
      },
    });
    const id = (created.structuredContent as { data: { id: string } }).data.id;
    expect(created.structuredContent).toMatchObject({
      ok: true,
      data: { occurredAt: "2026-12-01T20:00:00.000Z" },
    });
    expect(
      (
        await client.callTool({
          name: "mood_list_check_ins",
          arguments: {
            start: "2026-12-01T20:00:00.000Z",
            end: "2026-12-01T20:00:00.001Z",
            emotion_ids: [emotion.id],
            source: "spontaneous",
          },
        })
      ).structuredContent,
    ).toMatchObject({ ok: true, data: { items: [{ id }] } });
    expect(
      (
        await client.callTool({
          name: "mood_list_check_ins",
          arguments: { cursor: "missing" },
        })
      ).structuredContent,
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect(
      (await client.callTool({ name: "mood_get_check_in", arguments: { id } }))
        .structuredContent,
    ).toMatchObject({ ok: true, data: { id } });
    expect(
      (
        await client.callTool({
          name: "mood_update_check_in",
          arguments: {
            id,
            occurredAt: "2026-12-02T12:00:00-08:00",
            source: "spontaneous",
            note: null,
            contextTags: ["home"],
            selections: [{ emotionId: emotion.id, intensity: 4 }],
          },
        })
      ).structuredContent,
    ).toMatchObject({
      ok: true,
      data: {
        id,
        note: null,
        contextTags: ["home"],
        selections: [{ intensity: 4 }],
      },
    });
    expect(
      (
        await client.callTool({
          name: "mood_delete_check_in",
          arguments: { id },
        })
      ).structuredContent,
    ).toEqual({ ok: true, data: { id, deleted: true } });
    expect(
      (await client.callTool({ name: "mood_get_check_in", arguments: { id } }))
        .structuredContent,
    ).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });
});
