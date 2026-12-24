import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { review, skipReason, comments } from "../.github/claude-review.mjs";

const user = { type: "User", id: 1, login: "writer" };
const bot = { type: "Bot", id: 49699333, login: "dependabot[bot]" };
const repo = { id: 123 };
const pr = {
  user,
  number: 42,
  draft: false,
  state: "open",
  base: { repo, sha: "base" },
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

test("submit one inline review for the exact revision and reuse on reopen", async () => {
  const posted = [];
  let calls = 0;
  const api = async (path, body, diff) => {
    if (body) {
      assert.equal(path, "/pulls/42/reviews");
      posted.push({ ...body, state: "COMMENTED", user: { id: 41898282 } });
    } else if (path.includes("/reviews?")) {
      return path.endsWith("page=1") ? Array(100).fill({}) : posted;
    } else {
      assert.equal(path, "/pulls/42");
      return diff ? "synthetic diff" : pr;
    }
  };
  const ask = async (diff) => {
    calls++;
    assert.equal(diff, "synthetic diff");
    return [{ path: "example", line: 4, body: "Handle missing value" }];
  };
  await review(pr, api, ask);
  await review(pr, api, ask);
  assert.equal(calls, 1);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].event, "COMMENT");
  assert.equal(posted[0].commit_id, pr.head.sha);
  assert.equal(posted[0].comments[0].side, "RIGHT");
});

test("stale revisions, malformed findings and provider failures fail closed", async () => {
  const api = async (path, body, diff) => {
    assert.equal(body, undefined);
    return path.includes("/reviews") ? [] : diff ? "diff" : pr;
  };
  await assert.rejects(review({ ...pr, head: { sha: "old" } }, api), /PR changed/);
  await assert.rejects(
    review(pr, api, async () => {
      throw Error("unavailable");
    }),
    /unavailable/,
  );
  assert.throws(() => comments([{ line: 0 }]), /Invalid/);
});

test("workflow gate accepts only documented skips, completed reviews and merge groups", () => {
  const workflow = readFileSync(".github/workflows/claude-code-review.yml", "utf8");
  assert.match(workflow, /types: \[opened, reopened, synchronize, ready_for_review\]/);
  assert.doesNotMatch(workflow, /pull_request_target|contents: write/);
  assert.equal(workflow.match(/ref: \$\{\{ github.event.pull_request.base.sha \}\}/g)?.length, 2);
  const gate = workflow.split("run: |\n").at(-1);
  const run = (POLICY, DECISION, REVIEW, GITHUB_EVENT_NAME = "pull_request") =>
    spawnSync("bash", ["-c", gate], { env: { POLICY, DECISION, REVIEW, GITHUB_EVENT_NAME } })
      .status;
  assert.equal(run("success", "review", "success"), 0);
  assert.equal(run("success", "skip", "skipped"), 0);
  assert.equal(run("skipped", "", "skipped", "merge_group"), 0);
  assert.equal(run("failure", "", "skipped"), 1);
  for (const result of ["failure", "cancelled", "skipped"])
    assert.equal(run("success", "review", result), 1);
});

test("missing authentication fails before any provider request", async () => {
  const script = `
    import { review } from './.github/claude-review.mjs'
    const pr = ${JSON.stringify(pr)}
    await review(pr, async (path, body, diff) =>
      path.includes('/reviews') ? [] : diff ? 'synthetic diff' : pr)
  `;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", script, "fixture"], {
    env: {},
    encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Missing ANTHROPIC_API_KEY/);
});
