# Mood Goblin

“Excited” and “uneasy” can both describe the same afternoon. Mood Goblin lets
you record them together, in your own vocabulary, with as much or as little
detail as you want. It keeps the observations. You decide what they mean.

## Make a check-in

Try it with fictional entries on the [Workshop product page](https://geoffe-gallinger.com/workshop/mood-goblin/).

Start with the emotion vocabulary and add a word if the one you want is
missing. Select the emotions that fit, optionally give each an intensity, and
use a note or context tag to remember what was happening. Each check-in keeps
the names you chose even if the vocabulary changes later.

Ask for a summary over a date range in your time zone. It counts check-ins
and shows which emotions appeared together. A day without a check-in is simply a day without an observation.

Ask to see the dashboard for a wheel of the feelings you checked in over the
last seven days, with a count for each. It groups your words under a few plain
feelings and draws no conclusions from them. The dashboard page can also turn
back through the last twelve weeks, one wheel at a time.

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
