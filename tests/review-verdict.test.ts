import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { describe, expect, it } from "vitest";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const parser = path.join(projectRoot, "scripts/lib/review-verdict.sh");

function parse(body: string): string {
  return execFileSync(
    "bash",
    ["-c", 'source "$1"; parse_review_verdict "$2"', "bash", parser, body],
    { encoding: "utf8" },
  ).trim();
}

describe("review verdict parsing", () => {
  it("accepts an exact LGTM verdict", () => {
    expect(parse("Review complete\nVerdict: LGTM")).toBe("LGTM");
  });

  it("accepts an exact verdict under a Markdown heading", () => {
    expect(parse("Review complete\n## Verdict: CHANGES_REQUESTED")).toBe(
      "CHANGES_REQUESTED",
    );
  });

  it("does not accept commentary appended to a Markdown verdict heading", () => {
    expect(parse("## Verdict: CHANGES_REQUESTED — not LGTM")).toBe("");
  });

  it("does not accept LGTM text inside a changes-requested verdict", () => {
    expect(parse("Verdict: CHANGES_REQUESTED — not LGTM")).toBe("");
  });

  it("gives an exact rejection verdict precedence over surrounding LGTM text", () => {
    expect(parse("LGTM after fixes\nVerdict: CHANGES_REQUESTED")).toBe(
      "CHANGES_REQUESTED",
    );
  });
});
