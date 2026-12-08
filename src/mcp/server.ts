import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  ConflictError,
  EmotionRepository,
  NotFoundError,
} from "../persistence/emotion-repository.js";

const success = (data: unknown) => ({
  content: [
    { type: "text" as const, text: JSON.stringify({ ok: true, data }) },
  ],
  structuredContent: { ok: true, data },
});

const failure = (error: unknown) => {
  const code =
    error instanceof ConflictError
      ? "CONFLICT"
      : error instanceof NotFoundError
        ? "NOT_FOUND"
        : "VALIDATION_ERROR";
  const message = error instanceof Error ? error.message : "Invalid request.";
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({
          ok: false,
          error: { code, message, field: null },
        }),
      },
    ],
    structuredContent: { ok: false, error: { code, message, field: null } },
    isError: true,
  };
};

/** Creates the Mood Goblin MCP server backed by the supplied repository. */
export function createMoodMcpServer(emotions: EmotionRepository): McpServer {
  const server = new McpServer({ name: "mood-goblin", version: "0.1.0" });
  server.registerTool(
    "mood_list_emotions",
    {
      description: "List emotion vocabulary in canonical name order.",
      inputSchema: {
        include_archived: z.boolean().default(false),
        limit: z.number().int().min(1).max(100).default(50),
        cursor: z.string().optional(),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ include_archived, limit, cursor }) => {
      try {
        const all = emotions.list(include_archived);
        const start = cursor
          ? all.findIndex((item) => item.id === cursor) + 1
          : 0;
        if (cursor && start === 0) throw new Error("Cursor is not valid.");
        const items = all.slice(start, start + limit);
        const nextCursor =
          start + limit < all.length ? items[items.length - 1]?.id : null;
        return success({ items, next_cursor: nextCursor });
      } catch (error) {
        return failure(error);
      }
    },
  );
  server.registerTool(
    "mood_create_emotion",
    {
      description: "Create a custom emotion in the local vocabulary.",
      inputSchema: z
        .object({
          name: z.string(),
          description: z.string().nullable().optional(),
          color: z.string().nullable().optional(),
          icon: z.string().nullable().optional(),
          aliases: z.array(z.string()).optional(),
        })
        .strict(),
      annotations: { readOnlyHint: false, idempotentHint: false },
    },
    async (input) => {
      try {
        return success(emotions.create(input));
      } catch (error) {
        return failure(error);
      }
    },
  );
  const patchSchema = z
    .object({
      id: z.string().min(1),
      name: z.string().optional(),
      description: z.string().nullable().optional(),
      color: z.string().nullable().optional(),
      icon: z.string().nullable().optional(),
      aliases: z.array(z.string()).optional(),
      active: z.boolean().optional(),
    })
    .strict();
  server.registerTool(
    "mood_update_emotion",
    {
      description: "Update or reactivate an emotion.",
      inputSchema: patchSchema,
      annotations: { readOnlyHint: false, idempotentHint: true },
    },
    async ({ id, ...patch }) => {
      try {
        return success(emotions.update(id, patch));
      } catch (error) {
        return failure(error);
      }
    },
  );
  server.registerTool(
    "mood_archive_emotion",
    {
      description: "Archive an emotion while preserving historical selections.",
      inputSchema: { id: z.string().min(1) },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ id }) => {
      try {
        return success(emotions.archive(id));
      } catch (error) {
        return failure(error);
      }
    },
  );
  return server;
}
