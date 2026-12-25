import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import {
  alreadyReviewed,
  prepare,
  publish,
  skipReason,
  comments,
} from "../.github/claude-review.mjs";

const user = { type: "User", id: 1, login: "writer" };
const bot = { type: "Bot", id: 49699333, login: "dependabot[bot]" };
const repo = { id: 123 };
const pr = {
  user,
  number: 42,
  draft: false,
  state: "open",
  base: { repo, sha: "base", ref: "main" },
  head: { repo, sha: "revision", ref: "feature" },
};
const dependency = {
  ...pr,
  user: bot,
  head: { ...pr.head, ref: "dependabot/npm_and_yarn/example" },
};
const writer = async (login) => login === user.login;

test("only trusted writers and verified Dependabot events qualify", async () => {
  assert.equal(await skipReason(pr, user, writer), null);
  assert.equal(await skipReason(dependency, bot, writer), null);
  for (const [pull, sender] of [
    [{ ...pr, draft: true }, user],
    [{ ...pr, base: { ...pr.base, ref: "other" } }, user],
    [{ ...pr, head: { ...pr.head, repo: { id: 2 } } }, user],
    [pr, { ...user, id: 2, login: "reader" }],
    [pr, { type: "Bot", id: 3, login: "other[bot]" }],
    [{ ...dependency, user }, user],
    [dependency, { ...bot, id: 3 }],
    [dependency, user],
    [{ ...dependency, head: pr.head }, bot],
    [{ ...dependency, user: { ...bot, login: "fake" } }, bot],
  ])
    assert.ok(await skipReason(pull, sender, writer));
});

test("trusted publisher submits one inline review and reuses the exact base/head revision", async () => {
  const posted = [];
  let reads = 0;
  const api = async (path, body, diff) => {
    if (body) {
      assert.equal(path, "/pulls/42/reviews");
      posted.push({ ...body, state: "COMMENTED", user: { id: 41898282 } });
    } else if (path.includes("/reviews?")) {
      return path.endsWith("page=1") ? Array(100).fill({}) : posted;
    } else {
      assert.equal(path, "/pulls/42");
      if (diff) reads++;
      return diff ? "synthetic diff" : pr;
    }
  };
  assert.equal(await alreadyReviewed(pr, api), false);
  assert.equal(await prepare(pr, api), "synthetic diff");
  const result = { findings: [{ path: "example", line: 4, body: "Handle missing value" }] };
  await publish(pr, result, api);
  await publish(pr, result, api);
  assert.equal(reads, 1);
  assert.equal(await alreadyReviewed(pr, api), true);
  assert.equal(await alreadyReviewed({ ...pr, base: { ...pr.base, sha: "changed" } }, api), false);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].event, "COMMENT");
  assert.equal(posted[0].commit_id, pr.head.sha);
  assert.equal(posted[0].comments[0].side, "RIGHT");
});

test("stale revisions, overlarge diffs, invalid output and API failures fail closed", async () => {
  const api = async (path, body, diff) => {
    assert.equal(body, undefined);
    return path.includes("/reviews") ? [] : diff ? "diff" : pr;
  };
  await assert.rejects(prepare({ ...pr, head: { ...pr.head, sha: "old" } }, api), /PR changed/);
  await assert.rejects(
    publish({ ...pr, base: { ...pr.base, sha: "old" } }, { findings: [] }, api),
    /PR changed/,
  );
  await assert.rejects(publish(pr, {}, api), /Missing or invalid/);
  await assert.rejects(publish(pr, { findings: [{ line: 0 }] }, api), /Invalid/);
  await assert.rejects(
    prepare(pr, async (_path, _body, diff) => (diff ? "a".repeat(60001) : pr)),
    /exceeds/,
  );
  await assert.rejects(
    prepare(pr, async () => {
      throw Error("unavailable");
    }),
    /unavailable/,
  );
  assert.throws(() => comments([{ line: 0 }]), /Invalid/);
});

test("provider has no write token or PR checkout and review output must pass trusted publisher", () => {
  const workflow = readFileSync(".github/workflows/claude-code-review.yml", "utf8");
  assert.match(workflow, /types: \[opened, reopened, synchronize, ready_for_review\]/);
  assert.doesNotMatch(
    workflow,
    /pull_request_target|contents: write|ANTHROPIC_API_KEY|allowed_non_write_users|plugins:|plugin_marketplaces:/,
  );
  assert.equal(workflow.match(/ref: \$\{\{ github.event.pull_request.base.sha \}\}/g)?.length, 3);
  const provider = workflow.split("  review:\n")[1].split("  publish:\n")[0];
  assert.doesNotMatch(provider, /pull-requests: write|id-token: write|npm |git checkout/);
  assert.match(provider, /anthropics\/claude-code-action@[0-9a-f]{40}/);
  assert.match(provider, /claude_code_oauth_token: \$\{\{ secrets.CLAUDE_CODE_OAUTH_TOKEN \}\}/);
  assert.match(provider, /github_token: \$\{\{ github.token \}\}/);
  assert.match(provider, /--permission-mode default/);
  assert.match(provider, /--tools=/);
  assert.match(provider, /--setting-sources user/);
  assert.match(provider, /--strict-mcp-config/);
  assert.match(provider, /--disallowedTools "Bash,Read,Write,Edit/);
  assert.match(provider, /allowed_bots: dependabot\[bot\]/);
  assert.match(provider, /allow_fork_prs: false/);
  assert.match(provider, /restrict_untrusted_prs: true/);
  assert.match(provider, /structured_output/);
  const publisher = workflow.split("  publish:\n")[1].split("  gate:\n")[0];
  assert.doesNotMatch(publisher, /CLAUDE_CODE_OAUTH_TOKEN|secrets\./);
  assert.match(publisher, /pull-requests: write/);
  assert.match(publisher, /node .github\/claude-review.mjs publish/);
});

test("gate fails closed unless skipped by policy or publication succeeded", () => {
  const workflow = readFileSync(".github/workflows/claude-code-review.yml", "utf8");
  const gate = workflow.split("run: |\n").at(-1);
  const run = (POLICY, DECISION, REVIEW, PUBLISH, GITHUB_EVENT_NAME = "pull_request") =>
    spawnSync("bash", ["-c", gate], {
      env: { POLICY, DECISION, REVIEW, PUBLISH, GITHUB_EVENT_NAME },
    }).status;
  assert.equal(run("success", "review", "success", "success"), 0);
  assert.equal(run("success", "skip", "skipped", "skipped"), 0);
  assert.equal(run("skipped", "", "skipped", "skipped", "merge_group"), 0);
  assert.equal(run("failure", "", "skipped", "skipped"), 1);
  for (const result of ["failure", "cancelled", "skipped"])
    assert.equal(run("success", "review", "success", result), 1);
  assert.equal(run("success", "review", "failure", "skipped"), 1);
});

test("missing subscription authentication fails before the Claude step", () => {
  const workflow = readFileSync(".github/workflows/claude-code-review.yml", "utf8");
  const gate = workflow
    .split("name: Require subscription authentication")[1]
    .split("run: |\n")[1]
    .split("      - name:")[0];
  const result = spawnSync("bash", ["-c", gate], { env: {}, encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /Configure CLAUDE_CODE_OAUTH_TOKEN/);
});
