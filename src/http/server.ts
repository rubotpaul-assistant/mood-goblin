import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import { ValidationError } from "../domain/emotion.js";
import {
  ConflictError,
  EmotionRepository,
  NotFoundError,
} from "../persistence/emotion-repository.js";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const LOOPBACK_HOST = "127.0.0.1";
const ALLOWED_METHODS = "GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS";
const ALLOWED_HEADERS = "Content-Type,X-Mood-Goblin-Client,Idempotency-Key";

export interface HttpServerOptions {
  allowedOrigins?: readonly string[];
  emotions?: EmotionRepository;
  logger?: boolean;
}

type EmotionListQuery = {
  includeArchived: boolean;
  limit: number;
  cursor?: string;
};

function parseEmotionListQuery(value: unknown): EmotionListQuery {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError("Invalid emotion list query.", null);
  }
  const query = value as Record<string, unknown>;
  const allowed = new Set(["include_archived", "limit", "cursor"]);
  const unknown = Object.keys(query).find((key) => !allowed.has(key));
  if (unknown) throw new ValidationError(`Unknown field: ${unknown}.`, unknown);
  if (
    query.include_archived !== undefined &&
    query.include_archived !== "true" &&
    query.include_archived !== "false"
  ) {
    throw new ValidationError(
      "include_archived must be true or false.",
      "include_archived",
    );
  }
  const limit = query.limit === undefined ? 50 : Number(query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new ValidationError(
      "limit must be an integer from 1 through 100.",
      "limit",
    );
  }
  if (query.cursor !== undefined && typeof query.cursor !== "string") {
    throw new ValidationError("cursor must be a string.", "cursor");
  }
  return {
    includeArchived: query.include_archived === "true",
    limit,
    cursor: query.cursor,
  };
}

function sendDomainError(reply: FastifyReply, error: unknown) {
  if (
    error instanceof ConflictError ||
    error instanceof NotFoundError ||
    error instanceof ValidationError
  ) {
    const status =
      error instanceof ConflictError
        ? 409
        : error instanceof NotFoundError
          ? 404
          : 400;
    return reply.code(status).send({
      ok: false,
      error: {
        code: error.code,
        message: error.message,
        field: error instanceof ValidationError ? error.field : null,
      },
    });
  }
  reply.request.log.error(error, "Unhandled emotion API error");
  return reply.code(500).send({
    ok: false,
    error: {
      code: "INTEGRATION_UNAVAILABLE",
      message: "The local data store could not complete the request. Retry it.",
      field: null,
    },
  });
}

function registerEmotionRoutes(
  server: FastifyInstance,
  emotions: EmotionRepository,
): void {
  server.get("/api/emotions", async (request, reply) => {
    try {
      const { includeArchived, limit, cursor } = parseEmotionListQuery(
        request.query,
      );
      const all = emotions.list(includeArchived);
      const start = cursor
        ? all.findIndex((emotion) => emotion.id === cursor) + 1
        : 0;
      if (cursor && start === 0) {
        throw new ValidationError("Cursor is not valid.", "cursor");
      }
      const items = all.slice(start, start + limit);
      const nextCursor =
        start + limit < all.length
          ? (items[items.length - 1]?.id ?? null)
          : null;
      return { ok: true, data: { items, next_cursor: nextCursor } };
    } catch (error) {
      return sendDomainError(reply, error);
    }
  });
  server.post("/api/emotions", async (request, reply) => {
    try {
      const idempotencyKey = request.headers["idempotency-key"];
      if (idempotencyKey !== undefined && typeof idempotencyKey !== "string") {
        throw new ValidationError(
          "Idempotency-Key must be a single header value.",
          "idempotency_key",
        );
      }
      const result =
        idempotencyKey !== undefined
          ? emotions.createIdempotent(request.body, idempotencyKey)
          : { record: emotions.create(request.body), replayed: false };
      return reply.code(201).send({
        ok: true,
        data: { ...result.record, replayed: result.replayed },
      });
    } catch (error) {
      return sendDomainError(reply, error);
    }
  });
  server.patch<{ Params: { id: string } }>(
    "/api/emotions/:id",
    async (request, reply) => {
      try {
        return {
          ok: true,
          data: emotions.update(request.params.id, request.body),
        };
      } catch (error) {
        return sendDomainError(reply, error);
      }
    },
  );
  server.post<{ Params: { id: string } }>(
    "/api/emotions/:id/archive",
    async (request, reply) => {
      try {
        return { ok: true, data: emotions.archive(request.params.id) };
      } catch (error) {
        return sendDomainError(reply, error);
      }
    },
  );
}

function normalizeOrigins(origins: readonly string[]): Set<string> {
  const normalized = new Set<string>();
  for (const origin of origins) {
    const parsed = new URL(origin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error(`Unsupported HTTP origin protocol: ${parsed.protocol}`);
    }
    normalized.add(parsed.origin);
  }
  return normalized;
}

export function createHttpServer(
  options: HttpServerOptions = {},
): FastifyInstance {
  const allowedOrigins = normalizeOrigins(
    options.allowedOrigins ?? [
      "http://127.0.0.1:4173",
      "http://localhost:4173",
    ],
  );
  const server = Fastify({ logger: options.logger ?? false });

  server.addHook("onRequest", async (request, reply) => {
    const origin = request.headers.origin;
    if (origin !== undefined && !allowedOrigins.has(origin)) {
      return reply.code(403).send({
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message:
            "This request origin is not allowed. Use the local Mood Goblin UI.",
          field: null,
        },
      });
    }

    if (origin !== undefined) {
      reply.header("Access-Control-Allow-Origin", origin);
      reply.header("Access-Control-Allow-Methods", ALLOWED_METHODS);
      reply.header("Access-Control-Allow-Headers", ALLOWED_HEADERS);
      reply.header("Vary", "Origin");
    }

    if (
      MUTATING_METHODS.has(request.method) &&
      origin === undefined &&
      request.headers["x-mood-goblin-client"] !== "local"
    ) {
      return reply.code(403).send({
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message:
            "Local API mutations require an allowed Origin or X-Mood-Goblin-Client: local.",
          field: null,
        },
      });
    }
  });

  server.options("*", async (_request, reply) => reply.code(204).send());

  server.get("/health", async () => ({ ok: true, data: { status: "ready" } }));

  if (options.emotions) registerEmotionRoutes(server, options.emotions);

  return server;
}

export async function listenOnLoopback(
  server: FastifyInstance,
  port = 3000,
): Promise<string> {
  return server.listen({ host: LOOPBACK_HOST, port });
}
