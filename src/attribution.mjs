const SOURCES = new Set([
  "google",
  "bing",
  "duckduckgo",
  "yahoo",
  "brave",
  "chatgpt",
  "perplexity",
  "claude",
  "gemini",
  "copilot",
  "reddit",
  "instagram",
  "facebook",
  "threads",
  "bluesky",
  "producthunt",
  "youtube",
  "tiktok",
  "boardgamegeek",
  "newsletter",
  "apple",
  "direct",
  "other",
]);
const MEDIA = new Set([
  "organic",
  "cpc",
  "paid",
  "paid-search",
  "paid_social",
  "paid-social",
  "social",
  "email",
  "referral",
  "ai",
  "direct",
  "other",
]);
const CAMPAIGNS = new Set([
  "ledger-website",
  "ledger_website",
  "ledger-community-launch",
  "ledger_community_launch",
  "ledger-chatgpt-ads",
  "ledger_chatgpt_ads",
  "chatgpt-test-campaign",
  "chatgpt_test_campaign",
  "holiday-2026",
  "holiday_2026",
  "launch",
  "community",
  "organic",
  "website",
  "social",
  "newsletter",
]);
const ROUTES = new Set([
  "/",
  "/board-game-journal",
  "/shared-game-nights",
  "/board-game-tracker",
  "/board-game-score-tracker",
  "/alternatives/board-game-stats",
  "/privacy",
  "/support",
]);
const HOST_RULES = [
  ["google", "google.com"],
  ["google", "google.co.uk"],
  ["bing", "bing.com"],
  ["duckduckgo", "duckduckgo.com"],
  ["yahoo", "yahoo.com"],
  ["brave", "search.brave.com"],
  ["chatgpt", "chatgpt.com"],
  ["chatgpt", "openai.com"],
  ["perplexity", "perplexity.ai"],
  ["claude", "claude.ai"],
  ["gemini", "gemini.google.com"],
  ["copilot", "copilot.microsoft.com"],
  ["reddit", "reddit.com"],
  ["instagram", "instagram.com"],
  ["facebook", "facebook.com"],
  ["threads", "threads.net"],
  ["threads", "threads.com"],
  ["bluesky", "bsky.app"],
  ["producthunt", "producthunt.com"],
  ["youtube", "youtube.com"],
  ["tiktok", "tiktok.com"],
  ["boardgamegeek", "boardgamegeek.com"],
  ["apple", "apps.apple.com"],
];
const canonicalValue = (v, allowed) => {
  if (typeof v !== "string" || v.length > 80) return null;
  const normalized = v.toLowerCase().trim().replace(/\s+/g, "-");
  return allowed.has(normalized) ? normalized : null;
};
const match = (host, domain) => host === domain || host.endsWith("." + domain);
export const pagePath = (path) => {
  const p = path.replace(/\/$/, "") || "/";
  return ROUTES.has(p) ? p : "/other";
};
export function getAttribution(urlString, referrerString) {
  const url = new URL(urlString);
  let host = "";
  try {
    host = new URL(referrerString).hostname.toLowerCase();
  } catch {
    host = "";
  }
  const internal = host === url.hostname || match(host, "tabletopledger.com");
  const ref =
    !internal && host
      ? HOST_RULES.slice()
          .sort((a, b) => b[1].length - a[1].length)
          .find(([, domain]) => match(host, domain))
      : null;
  const refSource = ref ? ref[0] : host && !internal ? "other" : "direct";
  const source = canonicalValue(url.searchParams.get("utm_source"), SOURCES) || refSource;
  const inferred = ["google", "bing", "duckduckgo", "yahoo", "brave"].includes(source)
    ? "organic"
    : ["chatgpt", "perplexity", "claude", "gemini", "copilot"].includes(source)
      ? "ai"
      : ["reddit", "instagram", "facebook", "threads", "bluesky", "youtube", "tiktok"].includes(
            source,
          )
        ? "social"
        : source === "direct"
          ? "direct"
          : "referral";
  return {
    landing_path: pagePath(url.pathname),
    source,
    medium: canonicalValue(url.searchParams.get("utm_medium"), MEDIA) || inferred,
    campaign: canonicalValue(url.searchParams.get("utm_campaign"), CAMPAIGNS) || "none",
    referrer_host: ref ? ref[1] : refSource === "other" ? "other" : "none",
  };
}
export function validateStoredAttribution(value) {
  if (!value || typeof value !== "object") return null;
  const { landing_path, source, medium, campaign, referrer_host } = value;
  if (
    (!ROUTES.has(landing_path) && landing_path !== "/other") ||
    !SOURCES.has(source) ||
    !MEDIA.has(medium) ||
    (campaign !== "none" && !CAMPAIGNS.has(campaign)) ||
    !["none", "other", ...HOST_RULES.map((x) => x[1])].includes(referrer_host)
  )
    return null;
  return { landing_path, source, medium, campaign, referrer_host };
}
