import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const dependabot = (user) =>
  user?.type === "Bot" && user.id === 49699333 && user.login === "dependabot[bot]";

export async function skipReason(pr, sender, canWrite) {
  if (pr.draft) return "draft";
  if (pr.base.ref !== "main") return "non-default base";
  if (!pr.head.repo?.id || pr.head.repo.id !== pr.base.repo.id) return "fork or missing repository";
  const branch = pr.head.ref;
  if (dependabot(pr.user) || dependabot(sender)) {
    return dependabot(pr.user) && dependabot(sender) && /^dependabot\/.+/.test(branch)
      ? null
      : "Dependabot identity or branch mismatch";
  }
  if (/^dependabot(?:[/._-]|$)/i.test(branch)) return "reserved bot branch";
  for (const user of new Map([
    [pr.user.id, pr.user],
    [sender.id, sender],
  ]).values()) {
    if (user.type !== "User" || /\[bot\]$/i.test(user.login) || user.id === 49699333)
      return "unauthorized bot";
    if (!(await canWrite(user.login))) return "author or sender lacks write access";
  }
  return null;
}

async function request(url, options, service, format = "json") {
  const response = await fetch(url, { ...options, redirect: "error" });
  if (!response.ok) throw new Error(service + " returned HTTP " + response.status);
  return response[format]();
}

const github = (path, body, diff = false) =>
  request(
    "https://api.github.com/repos/" + process.env.GITHUB_REPOSITORY + path,
    {
      headers: {
        Authorization: "Bearer " + process.env.GH_TOKEN,
        Accept: diff ? "application/vnd.github.diff" : "application/vnd.github+json",
        "Content-Type": "application/json",
      },
      method: body ? "POST" : "GET",
      body: JSON.stringify(body),
    },
    "GitHub " + (body ? "review submission" : "read"),
    diff ? "text" : "json",
  );

const reviewPath = (pr) => "/pulls/" + pr.number;
const workflowPath = ".github/workflows/claude-code-review.yml";
const claude = (comment) => comment.user?.id === 209825114 && comment.user?.login === "claude[bot]";
const marker = (pr) => "<!-- website-claude-review:" + pr.base.sha + ":" + pr.head.sha + " -->";
export const receiptName = (pr) =>
  "website-claude-review-v2-" + pr.number + "-" + pr.base.sha + "-" + pr.head.sha;

async function pages(api, path) {
  const result = [];
  for (let page = 1; page <= 100; page++) {
    const rows = await api(path + (path.includes("?") ? "&" : "?") + "per_page=100&page=" + page);
    if (!Array.isArray(rows)) throw new Error("Invalid GitHub review history");
    result.push(...rows);
    if (rows.length < 100) return result;
  }
  throw new Error("Review history exceeds pagination limit");
}

export async function alreadyReviewed(pr, api = github) {
  // Respect an exact revision reviewed by the old workflow during migration.
  const previous = await pages(api, reviewPath(pr) + "/reviews");
  if (
    previous.some(
      (r) =>
        r.user?.id === 41898282 &&
        r.commit_id === pr.head.sha &&
        r.state === "COMMENTED" &&
        r.body?.startsWith(marker(pr)),
    )
  )
    return true;

  // Keep the visible conversation in the official plugin's normal format.
  // The receipt is instead an artifact written only after verification. Scope
  // it to the exact PR/base/head and require a successful trusted workflow run.
  const name = receiptName(pr);
  const result = await api("/actions/artifacts?name=" + encodeURIComponent(name) + "&per_page=100");
  if (!Array.isArray(result.artifacts) || result.total_count > 100)
    throw new Error("Invalid or excessive review receipt history");
  for (const artifact of result.artifacts) {
    const owner = artifact.workflow_run;
    if (
      artifact.name !== name ||
      artifact.expired ||
      !owner ||
      owner.repository_id !== pr.base.repo.id ||
      owner.head_repository_id !== pr.head.repo.id ||
      owner.head_sha !== pr.head.sha ||
      !Number.isSafeInteger(owner.id)
    )
      continue;
    const run = await api("/actions/runs/" + owner.id);
    if (
      run.id === owner.id &&
      run.path === workflowPath &&
      run.event === "pull_request" &&
      run.repository?.id === pr.base.repo.id &&
      run.head_repository?.id === pr.head.repo.id &&
      run.head_sha === pr.head.sha &&
      run.head_branch === pr.head.ref &&
      run.conclusion === "success"
    )
      return true;
  }
  return false;
}

export async function checkRevision(pr, api = github) {
  const current = await api(reviewPath(pr));
  if (
    current.head.sha !== pr.head.sha ||
    current.base.sha !== pr.base.sha ||
    current.draft ||
    current.state !== "open" ||
    current.head.repo?.id !== pr.head.repo.id ||
    current.base.repo?.id !== pr.base.repo.id ||
    current.base.ref !== pr.base.ref
  )
    throw new Error("PR changed or is no longer ready. Review the current revision.");
}

async function botComments(pr, api) {
  const [summary, inline] = await Promise.all([
    pages(api, "/issues/" + pr.number + "/comments"),
    pages(api, reviewPath(pr) + "/comments"),
  ]);
  return { summary: summary.filter(claude), inline: inline.filter(claude) };
}

export async function snapshot(pr, api = github) {
  await checkRevision(pr, api);
  const { summary, inline } = await botComments(pr, api);
  await checkRevision(pr, api);
  return { summary: summary.map((c) => c.id), inline: inline.map((c) => c.id) };
}

export async function verify(pr, before, api = github) {
  if (!Array.isArray(before?.summary) || !Array.isArray(before?.inline))
    throw new Error("Missing Claude comment snapshot");
  await checkRevision(pr, api);
  const { summary, inline } = await botComments(pr, api);
  const posted = [
    ...summary.filter(
      (c) =>
        !before.summary.includes(c.id) &&
        c.body?.startsWith("## Code review") &&
        c.body.includes("No issues found. Checked for bugs and CLAUDE.md compliance."),
    ),
    ...inline.filter(
      (c) =>
        !before.inline.includes(c.id) && c.original_commit_id === pr.head.sha && c.body?.trim(),
    ),
  ];
  await checkRevision(pr, api);
  if (!posted.length)
    throw new Error(
      "Claude did not publish a new official review for this revision. Inspect the plugin result.",
    );
  // The receipt contains IDs and public SHAs only, not source or credentials.
  return {
    base: pr.base.sha,
    head: pr.head.sha,
    number: pr.number,
    comments: posted.map((c) => c.id),
  };
}

async function main() {
  const { pull_request: pr, sender } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH));
  const reason = await skipReason(pr, sender, async (login) => {
    const { permission } = await github(
      "/collaborators/" + encodeURIComponent(login) + "/permission",
    );
    return ["admin", "maintain", "write"].includes(permission);
  });
  if (process.argv[2] === "policy") {
    const skip = reason || ((await alreadyReviewed(pr)) ? "exact revision already reviewed" : null);
    console.log(skip ? "Skipping Claude review: " + skip : "Eligible for review");
    appendFileSync(process.env.GITHUB_OUTPUT, "decision=" + (skip ? "skip" : "review") + "\n");
  } else {
    if (reason) throw new Error("Review eligibility changed: " + reason);
    const snapshotPath = join(process.env.RUNNER_TEMP, "website-claude-before.json");
    if (process.argv[2] === "snapshot") {
      writeFileSync(snapshotPath, JSON.stringify(await snapshot(pr)), { mode: 0o600 });
    } else if (process.argv[2] === "verify") {
      if (process.env.CLAUDE_CONCLUSION !== "success")
        throw new Error(
          "Claude subscription review did not complete. Check the App installation/workflow validation and authentication logs.",
        );
      const receipt = await verify(pr, JSON.parse(readFileSync(snapshotPath)));
      writeFileSync(
        join(process.env.RUNNER_TEMP, "website-claude-receipt.json"),
        JSON.stringify(receipt),
      );
      appendFileSync(process.env.GITHUB_OUTPUT, "name=" + receiptName(pr) + "\n");
    } else {
      throw new Error("Unknown review operation");
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
