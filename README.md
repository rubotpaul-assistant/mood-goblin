# Mood Goblin

Mood Goblin records emotional check-ins and reports descriptive statistics.
Test the hosted MCP connector from the [Workshop product page](https://geoffe-gallinger.com/workshop/mood-goblin/). The beta uses per-account Railway storage. Use fictional check-ins for testing.

## Try a check-in

1. List your emotions. A new account starts empty. Create an emotion such as “Curious” and save its ID from the response.
2. Record a spontaneous check-in with that ID, a timestamp with an explicit offset, and an optional 0–4 intensity. Supply an idempotency key for each create and reuse it if the same request is retried.
3. Ask for a summary with a start, an exclusive end and an IANA time zone. It counts check-ins, selections and pairs, gives the average of recorded intensities, and lists observed and missing local dates. Each request covers up to 366 days. Archiving an emotion retains the name recorded on earlier check-ins.

The 14 tools cover emotion vocabulary, check-ins, range summaries and reminder schedules. Schedules start disabled. Hosted testers can create, list, edit and delete schedules. Reminder delivery and a browser inbox are still in development.

## Run the MCP server locally

Use Node.js 22.13 or newer, install dependencies with `npm ci`, and run `npm run build`. Start `node dist/mcp/workshop.js` in a stdio MCP client with `WORKSHOP_DATA_DIR` set to an existing absolute directory you own. The server stores your records in `mood.sqlite` there.

The loopback HTTP module covers emotion CRUD. The summary, reminder delivery and file export services can also be exercised by the repository tests. The original local browser UI, broader HTTP API and portability workflows are tracked in [issue 26](https://github.com/rubotpaul-assistant/mood-goblin/issues/26).
