# Engineering decisions

## Greenfield stack

This repository contained only a README, so the revised prompt's greenfield defaults
are authoritative: TypeScript on the current supported Node.js LTS, React/Vite,
Fastify, SQLite migrations, the official MCP TypeScript SDK, Vitest, and Playwright.

## Boundaries and privacy

- Domain services remain independent of HTTP, MCP, UI, and reminder adapters.
- HTTP and MCP use the same SQLite database and service methods.
- The local HTTP listener binds only to loopback. MCP uses stdio.
- Application data lives under a configurable local application-data directory.
- Notes and other private text are never written to logs or URLs.
- SQLite is not described as encrypted. User-controlled exports and backups outside
  application control cannot be deleted by the application.

## Ownership and identifiers

The MVP is single-user and local. Internally, owner scope is still explicit so
idempotency keys and future adapters cannot cross ownership boundaries. New entity
IDs are opaque UUIDs. Effective event time is separate from creation/update time.

## Delivery scope

Reminders use a persisted in-app inbox and run only while the local application is
running. The product does not claim closed-app, operating-system, email, or push
delivery.
