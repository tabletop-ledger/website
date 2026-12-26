import { validateStoredAttribution } from "./attribution.mjs";

const IDLE_LIMIT = 30 * 60 * 1000;
const MAX_LENGTH = 24 * 60 * 60 * 1000;
const TAB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// PostHog generates UUIDv7 session IDs. Their first 48 bits encode the start time.
// Only bootstrap a still-active session after a full document navigation.
export function activeSession(visit, now = Date.now()) {
  const { sessionId, lastActivity } = visit;
  if (typeof sessionId !== "string" || !SESSION_ID.test(sessionId)) return;
  const start = parseInt(sessionId.slice(0, 13).replace("-", ""), 16);
  if (
    Number.isSafeInteger(lastActivity) &&
    start <= lastActivity &&
    lastActivity <= now &&
    now - lastActivity < IDLE_LIMIT &&
    now - start < MAX_LENGTH
  )
    return sessionId;
}

export function restoreVisit(stored, fresh) {
  const attribution = validateStoredAttribution(stored?.attribution);
  if (!attribution || typeof stored.id !== "string" || !TAB_ID.test(stored.id))
    return { id: crypto.randomUUID(), attribution: fresh };
  const sessionId = activeSession(stored);
  if (!sessionId) return { id: stored.id, attribution: fresh };
  return { id: stored.id, attribution, sessionId, lastActivity: stored.lastActivity };
}
