import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { describe, expect, it } from "vitest";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const statusScript = path.join(projectRoot, "scripts/pr-status.sh");

describe("PR merge status", () => {
  it("does not let an LGTM comment override requested changes", () => {
    const bin = mkdtempSync(path.join(tmpdir(), "mood-goblin-gh-"));
    const gh = path.join(bin, "gh");
    writeFileSync(
      gh,
      `#!/usr/bin/env bash
if [[ "$1 $2" == "repo view" ]]; then
  echo 'rubotpaul-assistant/mood-goblin'
elif [[ "$1 $2" == "pr view" ]]; then
  echo '{"title":"test","headRefName":"branch","headRefOid":"abc","reviewDecision":"CHANGES_REQUESTED","comments":[{"body":"Verdict: LGTM"}]}'
elif [[ "$1 $2" == "run list" ]]; then
  echo '[{"databaseId":1,"conclusion":"success","status":"completed","headSha":"abc"}]'
elif [[ "$1 $2" == "run view" ]]; then
  echo '{"jobs":[{"conclusion":"success","name":"quality"}]}'
else
  exit 2
fi
`,
    );
    chmodSync(gh, 0o755);

    let output: string;
    try {
      output = execFileSync("bash", [statusScript, "status", "2"], {
        encoding: "utf8",
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
      });
    } catch (error) {
      output = (error as { stdout: string }).stdout;
    }

    expect(output).toContain("Claude Review: ✗ CHANGES_REQUESTED");
    expect(output).toContain("Verdict: NOT READY TO MERGE");
  });
});
