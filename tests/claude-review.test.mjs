import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import {
  knownReviewOutcome,
  snapshot,
  verify,
  receiptName,
  reviewerOnlyChange,
  skipReason,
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

const official = { id: 209825114, login: "claude[bot]" };
const goodSummary = {
  id: 21,
  user: official,
  body: "## Code review\n\nNo issues found. Checked for bugs and CLAUDE.md compliance.",
};
const goodInline = {
  id: 22,
  user: official,
  body: "Handle missing value",
  original_commit_id: pr.head.sha,
};
const receipt = {
  name: receiptName(pr),
  expired: false,
  workflow_run: {
    id: 101,
    repository_id: repo.id,
    head_repository_id: repo.id,
    head_sha: pr.head.sha,
  },
};
const run = {
  id: 101,
  path: ".github/workflows/claude-code-review.yml",
  event: "pull_request",
  repository: repo,
  head_repository: repo,
  head_sha: pr.head.sha,
  head_branch: pr.head.ref,
  conclusion: "success",
};
function apiFixture({
  summaries = [],
  inline = [],
  artifacts = [],
  review = [],
  job = run,
  current = pr,
  files = [],
} = {}) {
  return async (path, body) => {
    assert.equal(body, undefined, "helper must be read-only");
    if (path.startsWith("/issues/42/comments?")) return summaries;
    if (path.startsWith("/pulls/42/comments?")) return inline;
    if (path.startsWith("/pulls/42/reviews?")) return review;
    if (path.startsWith("/pulls/42/files?")) return files;
    if (path.startsWith("/actions/artifacts?")) return { artifacts, total_count: artifacts.length };
    if (path === "/actions/runs/101") return job;
    assert.equal(path, "/pulls/42");
    return current;
  };
}

test("deduplicates exact legacy and successful official receipts, not stale or unrelated runs", async () => {
  assert.equal(await knownReviewOutcome(pr, apiFixture()), null);
  assert.equal(await knownReviewOutcome(pr, apiFixture({ artifacts: [receipt] })), "reviewed");
  for (const job of [
    { ...run, conclusion: "failure" },
    { ...run, path: ".github/workflows/untrusted.yml" },
    { ...run, head_repository: { id: 9 } },
    { ...run, head_sha: "different" },
    { ...run, event: "push" },
  ])
    assert.equal(await knownReviewOutcome(pr, apiFixture({ artifacts: [receipt], job })), null);
  for (const artifact of [
    { ...receipt, expired: true },
    { ...receipt, name: "wrong" },
    { ...receipt, workflow_run: { ...receipt.workflow_run, head_repository_id: 9 } },
  ])
    assert.equal(await knownReviewOutcome(pr, apiFixture({ artifacts: [artifact] })), null);
  assert.equal(
    await knownReviewOutcome(
      { ...pr, base: { ...pr.base, sha: "changed" } },
      apiFixture({ artifacts: [receipt] }),
    ),
    null,
  );
  assert.equal(
    await knownReviewOutcome(
      pr,
      apiFixture({
        review: [
          {
            user: { id: 41898282 },
            state: "COMMENTED",
            commit_id: pr.head.sha,
            body: "<!-- website-claude-review:base:revision -->",
          },
        ],
      }),
    ),
    "reviewed",
  );
  assert.equal(
    await knownReviewOutcome(
      pr,
      apiFixture({ artifacts: [{ ...receipt, name: receiptName(pr, "skipped_trivial") }] }),
    ),
    "skipped_trivial",
  );
});

test("verify official no-issues comment or confirmed inline on exact head, not an older or spoofed bot comment", async () => {
  const before = await snapshot(pr, apiFixture({ summaries: [goodSummary] }));
  await assert.rejects(
    verify(pr, before, apiFixture({ summaries: [goodSummary] })),
    /did not publish/,
  );
  await assert.rejects(
    verify(
      pr,
      before,
      apiFixture({
        summaries: [{ ...goodSummary, id: 23, user: { id: 1, login: "claude[bot]" } }],
      }),
    ),
    /did not publish/,
  );
  await assert.rejects(
    verify(pr, before, apiFixture({ inline: [{ ...goodInline, original_commit_id: "old" }] })),
    /did not publish/,
  );
  assert.deepEqual(await verify(pr, before, apiFixture({ inline: [goodInline] })), {
    base: pr.base.sha,
    head: pr.head.sha,
    number: 42,
    outcome: "reviewed",
    comments: [22],
  });
  assert.deepEqual(
    await verify(pr, before, apiFixture({ summaries: [{ ...goodSummary, id: 23 }] })),
    { base: pr.base.sha, head: pr.head.sha, number: 42, outcome: "reviewed", comments: [23] },
  );
});

test("documented skip outcomes are distinct from fresh feedback and unsupported skips fail", async () => {
  const before = { summary: [], inline: [] };
  assert.equal(
    (await verify(pr, before, apiFixture(), { outcome: "skipped_trivial" })).outcome,
    "skipped_trivial",
  );
  await assert.rejects(
    verify(pr, before, apiFixture(), { outcome: "reviewed" }),
    /did not publish/,
  );
  await assert.rejects(
    verify(pr, before, apiFixture(), { outcome: "skipped_previous" }),
    /did not publish/,
  );
  await assert.rejects(
    verify(pr, before, apiFixture(), { outcome: "skipped_automated" }),
    /did not publish/,
  );
  assert.equal(
    (
      await verify(dependency, before, apiFixture({ current: dependency }), {
        outcome: "skipped_automated",
      })
    ).outcome,
    "skipped_automated",
  );
  const previous = { summary: [21], inline: [] };
  assert.equal(
    (
      await verify(pr, previous, apiFixture({ summaries: [goodSummary] }), {
        outcome: "skipped_previous",
      })
    ).outcome,
    "skipped_previous",
  );
  await assert.rejects(
    verify(pr, before, apiFixture({ inline: [goodInline] }), { outcome: "skipped_trivial" }),
    /conflict/,
  );
});

test("self-changing review workflow has a narrow maintainer-only migration skip", async () => {
  const workflow = { filename: ".github/workflows/claude-code-review.yml" };
  assert.equal(
    await reviewerOnlyChange(
      pr,
      user,
      apiFixture({ files: [workflow, { filename: ".github/claude-review.mjs" }] }),
    ),
    true,
  );
  assert.equal(
    await reviewerOnlyChange(
      pr,
      user,
      apiFixture({ files: [workflow, { filename: "src/app.js" }] }),
    ),
    false,
  );
  assert.equal(
    await reviewerOnlyChange(pr, user, apiFixture({ files: [{ filename: "README.md" }] })),
    false,
  );
  assert.equal(await reviewerOnlyChange(dependency, bot, apiFixture({ files: [workflow] })), false);
  assert.equal(
    await reviewerOnlyChange(
      pr,
      user,
      apiFixture({ files: [{ ...workflow, previous_filename: "src/app.js" }] }),
    ),
    false,
  );
});

test("revision drift, malformed snapshot and API failure stop the gate", async () => {
  await assert.rejects(
    snapshot(pr, apiFixture({ current: { ...pr, head: { ...pr.head, sha: "old" } } })),
    /PR changed/,
  );
  await assert.rejects(verify(pr, {}, apiFixture()), /Missing Claude comment snapshot/);
  await assert.rejects(
    verify(
      pr,
      { summary: [], inline: [] },
      apiFixture({ current: { ...pr, base: { ...pr.base, sha: "old" } } }),
    ),
    /PR changed/,
  );
  await assert.rejects(
    snapshot(pr, async () => {
      throw Error("unavailable");
    }),
    /unavailable/,
  );
});

test("official plugin uses App-authored comments, trusted base and narrowly scoped tools", () => {
  const workflow = readFileSync(".github/workflows/claude-code-review.yml", "utf8");
  assert.match(workflow, /types: \[opened, reopened, synchronize, ready_for_review\]/);
  assert.doesNotMatch(
    workflow,
    /pull_request_target|contents: write|ANTHROPIC_API_KEY|allowed_non_write_users|github_token:|npm |git checkout|Bash\(\*\)/,
  );
  assert.match(workflow, /ref: \$\{\{ github.event.pull_request.base.sha \}\}/);
  assert.match(workflow, /path: review-policy/);
  assert.match(workflow, /ref: [0-9a-f]{40}/);
  assert.match(workflow, /anthropics\/claude-code-action@[0-9a-f]{40}/);
  assert.match(workflow, /claude_code_oauth_token: \$\{\{ secrets.CLAUDE_CODE_OAUTH_TOKEN \}\}/);
  assert.match(workflow, /id-token: write/);
  assert.match(workflow, /contents: read\n {12}pull_requests: write\n {12}issues: read/);
  assert.match(workflow, /plugins: 'code-review@claude-code-plugins'/);
  assert.match(workflow, /\/code-review:code-review --comment/);
  assert.match(workflow, /--permission-mode default/);
  assert.match(workflow, /--setting-sources user/);
  assert.match(workflow, /mcp__github_inline_comment__create_inline_comment/);
  assert.match(workflow, /allowed_bots: dependabot\[bot\]/);
  assert.match(workflow, /allow_fork_prs: false/);
  assert.match(workflow, /restrict_untrusted_prs: true/);
  assert.match(workflow, /node review-policy\/\.github\/claude-review.mjs snapshot/);
  assert.match(workflow, /node review-policy\/\.github\/claude-review.mjs verify/);
  assert.match(workflow, /actions\/upload-artifact@[0-9a-f]{40}/);
  assert.ok(
    workflow.indexOf("claude-review.mjs verify") < workflow.indexOf("actions/upload-artifact@"),
  );
  assert.match(workflow, /structured_output/);
});

test("gate fails closed unless skipped by trusted policy or official review outcome verified", () => {
  const workflow = readFileSync(".github/workflows/claude-code-review.yml", "utf8");
  const gate = workflow.split("run: |\n").at(-1);
  const runGate = (POLICY, DECISION, REVIEW, OUTCOME, GITHUB_EVENT_NAME = "pull_request") =>
    spawnSync("bash", ["-c", gate], {
      env: { POLICY, DECISION, REVIEW, OUTCOME, GITHUB_EVENT_NAME },
    }).status;
  assert.equal(runGate("success", "review", "success", "reviewed"), 0);
  for (const outcome of ["skipped_trivial", "skipped_previous", "skipped_automated"])
    assert.equal(runGate("success", "review", "success", outcome), 0);
  assert.equal(runGate("success", "review", "success", ""), 1);
  assert.equal(runGate("success", "skip", "skipped", ""), 0);
  assert.equal(runGate("skipped", "", "skipped", "", "merge_group"), 0);
  assert.equal(runGate("failure", "", "skipped", ""), 1);
  for (const result of ["failure", "cancelled", "skipped"])
    assert.equal(runGate("success", "review", result, "reviewed"), 1);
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
