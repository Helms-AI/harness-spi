import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

test("merge test is opt-in and never deploys", () => {
  const workflow = readFileSync(".github/workflows/probe-spi.yml", "utf8");
  assert.match(workflow, /test_auto_merge:\s+description: .*\s+type: boolean\s+default: false/);
  assert.match(workflow, /if: inputs.test_auto_merge && github.repository == 'Helms-AI\/harness-spi'/);
  const yaml = "on:\n  pull_request:\n    branches: [main]\n  push:\n    branches: [main]\n";
  const filter = spawnSync("bash", ["-c", "source .github/merge-probe/common.sh; adapt_filter"], {
    input: yaml, encoding: "utf8", env: { PATH: process.env.PATH, GITHUB_SHA: "a".repeat(40) }
  });
  assert.equal(filter.stdout, yaml.replace("[main]", "[chore/spi-base-" + "a".repeat(40) + "]"));
});

test("rejects retargeted, stale or foreign PRs and unsafe cleanup", () => {
  const branch = "chore/spi-base-" + "a".repeat(40);
  const initial = { baseRefName: branch, headRefName: "chore/spi-head-123-1", baseRefOid: "base",
    headRefOid: "head", isCrossRepository: false, state: "OPEN", isDraft: false, number: 42 };
  function valid(input: typeof initial): boolean {
    return spawnSync("bash", ["-c", "source .github/merge-probe/common.sh; verify_identity"], {
      env: { PATH: process.env.PATH, GITHUB_SHA: "a".repeat(40), head: "head", base: "base",
        pr: "42", topic: initial.headRefName }, input: JSON.stringify(input)
    }).status === 0;
  }
  assert.ok(valid(initial));
  for (const change of [{ baseRefName: "main" }, { baseRefOid: "other" }, { headRefOid: "other" },
    { isCrossRepository: true }, { isDraft: true }, { number: 41 }]) assert.ok(!valid({ ...initial, ...change }));
  for (const [name, sha] of [[branch, "wrong"], ["main", "base"], [branch, "base"]] as const) {
    const result = spawnSync("bash", ["-c", `
      source .github/merge-probe/common.sh
      sleep() { :; }
      gh() {
        if [[ "$*" == *DELETE* ]]; then echo deleted >&2
        else echo '[{"ref":"refs/heads/${name}","object":{"sha":"base"}}]'; fi
      }
      remove_ref "$name" "$sha"
    `], { encoding: "utf8", env: { PATH: process.env.PATH, GITHUB_SHA: "a".repeat(40), name, sha, repo: "repos/example" } });
    assert.equal(result.stderr.includes("deleted"), name === branch && sha === "base");
  }
});

test("cleanup retries stale reads without repeating a delete", () => {
  const result = spawnSync("bash", ["-c", `
    source .github/merge-probe/common.sh
    sleep() { :; }
    gh() {
      if [[ "$*" == *DELETE* ]]; then echo deleted >&2; return; fi
      read -r state
      if [[ $state == present ]]; then
        echo '[{"ref":"refs/heads/chore/spi-head-1-1","object":{"sha":"head"}}]'
      else echo '[]'; fi
    }
    remove_ref chore/spi-head-1-1 head
  `], { input: "present\npresent\nabsent\n", encoding: "utf8",
    env: { PATH: process.env.PATH, GITHUB_SHA: "a".repeat(40), repo: "repos/example" } });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, "deleted\n");
});
