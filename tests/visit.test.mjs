import { test } from "node:test";
import assert from "node:assert/strict";
import { activeSession, restoreVisit } from "../src/visit.mjs";
import { getAttribution } from "../src/attribution.mjs";

const now = Date.now();
const fresh = getAttribution("https://tabletopledger.com/support", "");
const previous = getAttribution("https://tabletopledger.com/?utm_source=reddit", "");

function sessionAt(start) {
  const hex = start.toString(16).padStart(12, "0");
  return hex.slice(0, 8) + "-" + hex.slice(8) + "-7210-a123-0123456789ab";
}
const stored = {
  id: crypto.randomUUID(),
  attribution: previous,
  sessionId: sessionAt(now - 60000),
  lastActivity: now - 30000,
};

test("active visits keep the tab, attribution and native session across documents", () => {
  const saved = { ...stored, attribution: { ...previous, extra: "secret" }, extra: "secret" };
  assert.deepEqual(restoreVisit(saved, fresh), stored);
});

test("session inactivity, maximum lifetime and invalid clocks expire independently", () => {
  const start = now - 60_000;
  const minute = 60_000;
  const day = 24 * 60 * minute;
  assert.equal(activeSession(stored, stored.lastActivity + 30 * minute - 1), stored.sessionId);
  assert.equal(activeSession(stored, stored.lastActivity + 30 * minute), undefined);
  const recent = { ...stored, lastActivity: start + day - minute };
  assert.equal(activeSession(recent, start + day - 1), stored.sessionId);
  assert.equal(activeSession(recent, start + day), undefined);
  assert.equal(activeSession(stored, now - minute), undefined);
  assert.equal(activeSession({ ...stored, lastActivity: start - 1 }, now), undefined);
});

test("expired, corrupt and legacy sessions preserve only the anonymous tab ID", () => {
  for (const sessionId of [
    undefined,
    crypto.randomUUID(),
    "secret",
    sessionAt(now + 60_000),
    sessionAt(now - 86_401_000),
  ]) {
    assert.deepEqual(restoreVisit({ ...stored, sessionId }, fresh), {
      id: stored.id,
      attribution: fresh,
    });
  }
});

test("tampered identities and attribution cannot enter a native event", () => {
  for (const value of [
    null,
    { ...stored, id: "secret" },
    { ...stored, attribution: { ...previous, referrer_host: "private.example.com" } },
  ]) {
    const visit = restoreVisit(value, fresh);
    assert.notEqual(visit.id, stored.id);
    assert.notEqual(visit.id, "secret");
    assert.equal(visit.sessionId, undefined);
    assert.deepEqual(visit.attribution, fresh);
  }
});
