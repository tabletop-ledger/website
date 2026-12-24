import { test } from "node:test";
import assert from "node:assert/strict";
import { getAttribution, validateStoredAttribution, pagePath } from "../src/attribution.mjs";
test("recognizes search and AI referrers, never the full URL", () => {
  assert.deepEqual(
    getAttribution(
      "https://tabletopledger.com/board-game-journal",
      "https://www.google.com/search?q=personal%20query",
    ),
    {
      landing_path: "/board-game-journal",
      source: "google",
      medium: "organic",
      campaign: "none",
      referrer_host: "google.com",
    },
  );
  assert.equal(
    getAttribution("https://tabletopledger.com/", "https://chatgpt.com/c/private").medium,
    "ai",
  );
});
test("accepts bounded attribution only", () => {
  const v = getAttribution(
    "https://tabletopledger.com/?utm_source=reddit&utm_medium=social&utm_campaign=Ledger%20Community%20Launch&secret=private",
    "https://user-secret.invalid/private/path",
  );
  assert.equal(v.source, "reddit");
  assert.equal(v.campaign, "ledger-community-launch");
  assert.equal(v.referrer_host, "other");
  assert.equal(
    getAttribution(
      "https://tabletopledger.com/?utm_campaign=user%40mail.com&utm_source=user%40mail.com",
      "",
    ).campaign,
    "none",
  );
  assert.equal(pagePath("/private/path"), "/other");
  assert.equal(validateStoredAttribution({ ...v, campaign: "not-allowed" }), null);
  assert.deepEqual(validateStoredAttribution({ ...v, extra: "bad" }), v);
});
