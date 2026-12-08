# Mood Goblin acceptance checklist

This checklist tracks the revised standalone product prompt. A box is checked only
after the named behavior has an automated test and the recorded command passes.

## Foundation

- [ ] SQLite migrations persist stable IDs, UTC timestamps, and IANA timezones.
- [ ] Service validation is shared by HTTP and MCP and rejects unknown fields.
- [ ] Idempotent writes are safe under retry and reject payload conflicts.

## Product workflows

- [ ] Emotion vocabulary supports create, update, archive, and historical snapshots.
- [ ] Check-ins support atomic create, read, update, delete, filters, and backdating.
- [ ] Range summaries handle timezone buckets, intensity denominators, co-occurrence,
      and missing dates without interpretation.
- [ ] Reminder schedules, quiet hours, DST, restart catch-up, and concurrent delivery
      retries match the prompt.
- [ ] JSON/CSV export and confirmed full deletion cover all personal entities.

## Surfaces and gates

- [ ] Required UI screens persist through the shared service layer.
- [ ] Every required `mood_*` MCP tool passes discovery, schema, and stdio transport tests.
- [ ] HTTP binds to loopback, validates origins, and protects mutations.
- [ ] Persistence-after-restart and browser workflows pass.
- [ ] `npm run format:check`
- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run test:e2e`
- [ ] `npm run build`
- [ ] Dependency and security checks pass.

## Recorded outcomes

No completion gates have passed yet. Initial repository baseline contained only a
README and had no test or build command.
