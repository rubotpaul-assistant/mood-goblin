# Mood Goblin

“Excited” and “uneasy” can both describe the same afternoon. Mood Goblin lets
you record them together, in your own vocabulary, with as much or as little
detail as you want. It keeps the observations. You decide what they mean.

## Make a check-in

Start with the emotion vocabulary and add a word if the one you want is
missing. Select the emotions that fit, optionally give each an intensity, and
use a note or context tag to remember what was happening. Each check-in keeps
the names you chose even if the vocabulary changes later.

The local data model uses SQLite. Its [summary logic](src/domain/summary.ts)
describes the entries in a date range, including which emotions appeared
together. A day without a check-in is simply a day without an observation.

## Try the connector

From the repository root with a supported Node.js runtime and npm installed:

```sh
npm ci
npm run test:workshop
```

The smoke test builds the TypeScript server and exercises the Workshop
connector over standard input and output. For a local MCP client, build with
`npm run build`, create a private directory for your data, set
`WORKSHOP_DATA_DIR` to its absolute path, and launch
`node dist/mcp/workshop.js` from the repository root. Ask the client to list
your emotion vocabulary for a first read. The
[MCP implementation](src/mcp/server.ts) defines the available tools.
