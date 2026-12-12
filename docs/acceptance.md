# Mood Goblin acceptance checklist

The original brief covers a local browser application and an MCP server. The hosted Workshop beta supplies the connector. This checklist distinguishes the tested workflows from the remaining local product work.

## Available and tested

- [x] SQLite persistence, stable IDs, UTC check-in timestamps, reminder IANA time zones and restart tests.
- [x] Emotion creation, updates, archive, reactivation and historical check-in snapshots.
- [x] Check-in create, read, update, delete, filters, and backdating.
- [x] Durable caller-supplied retry keys on emotion, check-in and reminder creation. Identical retries return the original ID. Changed payloads conflict.
- [x] Timezone range summaries with intensity denominators, co-occurrence counts and missing dates.
- [x] Create, list, pause, edit and delete reminder schedules. Quiet-hour, DST, catch-up and occurrence deduplication library tests.
- [x] Per-account stdio workflow rehearsal with separate SQLite stores and a fresh server process for each tool call.
- [x] Loopback-only Fastify emotion API with origin checks and mutation protection.
- [x] Local library operations for JSON/CSV export and confirmed full deletion.

## Remaining product work

- [ ] Local browser UI, packaged loopback server entry point, and HTTP parity for check-ins, reminders and summaries.
- [ ] Runnable in-app reminder delivery loop and visible inbox. The Workshop only stores schedules.
- [ ] User-facing export, confirmed full deletion and end-to-end browser tests.

These items are tracked in [issue 26](https://github.com/rubotpaul-assistant/mood-goblin/issues/26).

## Verification

Run `npm ci`, `npm run format:check`, `npm run lint`, `npm run type-check`, `npm run test:coverage` and `npm run test:workshop`. The last command builds the app and exercises the stdio transport. Run `python3 -B -m unittest discover -s tests -p test_workshop_transport.py` for the authenticated HTTP gateway contract with a fixture grant.
