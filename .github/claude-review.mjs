import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";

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

export function comments(findings) {
  if (!Array.isArray(findings) || findings.length > 10) throw new Error("Invalid Claude report");
  return findings.map(({ path, line, body }) => {
    if (
      typeof path !== "string" ||
      !path ||
      !Number.isSafeInteger(line) ||
      line < 1 ||
      typeof body !== "string" ||
      !body.trim() ||
      body.length > 3000
    )
      throw new Error("Invalid Claude finding");
    // Treat output as plain text, never as GitHub commands or Markdown embeds.
    return {
      path,
      line,
      side: "RIGHT",
      body: body.replaceAll("@", "＠").replace(/[\\<>![\]`]/g, "\\$&"),
    };
  });
}

const reviewPath = (pr) => "/pulls/" + pr.number;
const marker = (pr) => "<!-- website-claude-review:" + pr.base.sha + ":" + pr.head.sha + " -->";

export async function alreadyReviewed(pr, api = github) {
  for (let page = 1; page <= 100; page++) {
    const reviews = await api(reviewPath(pr) + "/reviews?per_page=100&page=" + page);
    if (!Array.isArray(reviews)) throw new Error("Invalid review history");
    if (
      reviews.some(
        (r) =>
          r.user?.id === 41898282 &&
          r.commit_id === pr.head.sha &&
          r.state === "COMMENTED" &&
          r.body?.startsWith(marker(pr)),
      )
    )
      return true;
    if (reviews.length < 100) return false;
  }
  throw new Error("Review history exceeds pagination limit");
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

export async function prepare(pr, api = github) {
  await checkRevision(pr, api);
  const diff = await api(reviewPath(pr), undefined, true);
  await checkRevision(pr, api);
  // GitHub Actions passes this data as an action input/environment value.
  // Stay below Linux's per-variable limit and fail rather than truncate.
  if (typeof diff !== "string" || Buffer.byteLength(diff, "utf8") > 60_000)
    throw new Error("PR diff exceeds the supported review size.");
  return diff;
}

export async function publish(pr, report, api = github) {
  await checkRevision(pr, api);
  if (await alreadyReviewed(pr, api)) {
    console.log("Already reviewed this exact revision.");
    return;
  }
  if (!report || typeof report !== "object" || !Array.isArray(report.findings))
    throw new Error("Missing or invalid structured Claude review.");
  const inline = comments(report.findings);
  await checkRevision(pr, api);
  await api(reviewPath(pr) + "/reviews", {
    commit_id: pr.head.sha,
    event: "COMMENT",
    comments: inline,
    body:
      marker(pr) +
      "\nClaude review — " +
      (inline.length ? inline.length + " inline finding(s)." : "No actionable findings."),
  });
}

export function writeDiff(diff) {
  const delimiter = "review_" + randomUUID();
  if (diff.split(/\r?\n/).includes(delimiter)) throw new Error("Invalid diff delimiter");
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    "diff<<" + delimiter + "\n" + diff + "\n" + delimiter + "\n",
  );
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
    if (process.argv[2] === "prepare") {
      writeDiff(await prepare(pr));
    } else if (process.argv[2] === "publish") {
      if (!process.env.CLAUDE_RESULT) throw new Error("Claude did not return structured output.");
      await publish(pr, JSON.parse(process.env.CLAUDE_RESULT));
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
