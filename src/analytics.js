import { getAttribution, pagePath } from "./attribution.mjs";
import { sanitizeError, startErrors } from "./errors.mjs";
import { activeSession, restoreVisit } from "./visit.mjs";
import { sanitizeVitals, startVitals } from "./vitals.mjs";

const CONSENT = "ledger-website-analytics-v1";
const GRANT = "granted-v2";
const SESSION = "ledger-website-visit-v1";
const EXCLUDED = "ledger-website-excluded";
const TEST_CAMPAIGNS = new Set(["chatgpt-test-campaign", "chatgpt_test_campaign"]);
const canonicalHost = /^(www\.)?tabletopledger\.com$/;
const token = document.documentElement.dataset.posthogToken;
const allowed = canonicalHost.test(location.hostname) && !!token;
const choices = document.querySelector("[data-consent-banner]");
const controls = document.querySelector("[data-privacy-controls]");
const status = document.querySelector("[data-privacy-status]");
const POSITIONS = new Set(["nav", "hero", "sample", "features", "guide", "footer", "bottom"]);
const EVENTS = new Set([
  "$pageview",
  "$pageleave",
  "$web_vitals",
  "$exception",
  "website_page_view",
  "website_app_store_click",
  "$autocapture",
]);
let choice = readChoice(),
  excluded = excludeTab(),
  stopVitals,
  stopErrors,
  sdk,
  loading = false,
  visit,
  viewing = false;

function safeRead(store, key) {
  try {
    return window[store].getItem(key);
  } catch {
    return null;
  }
}
function safeSet(store, key, val) {
  try {
    window[store].setItem(key, val);
  } catch {
    /* Storage may be blocked by browser privacy settings. */
  }
}
function safeRemove(store, key) {
  try {
    window[store].removeItem(key);
  } catch {
    /* Storage may be blocked by browser privacy settings. */
  }
}
function readChoice() {
  // Keep earlier refusals. An earlier grant did not cover diagnostics.
  const saved = safeRead("localStorage", CONSENT);
  return saved === GRANT ? "granted" : saved === "declined" ? "declined" : null;
}
function storedVisit() {
  try {
    return JSON.parse(safeRead("sessionStorage", SESSION) || "null");
  } catch {
    // Ignore malformed tab state.
    return null;
  }
}
function excludeTab() {
  if (safeRead("sessionStorage", EXCLUDED) === "1") return true;
  const params = new URLSearchParams(location.search);
  // Check the URL independently of first-touch attribution, even in a returning tab.
  if (
    !params.getAll("analytics").includes("internal") &&
    !params
      .getAll("utm_campaign")
      .some((value) => TEST_CAMPAIGNS.has(value.trim().toLowerCase().replace(/\s+/g, "-"))) &&
    !TEST_CAMPAIGNS.has(storedVisit()?.attribution?.campaign)
  )
    return false;
  safeSet("sessionStorage", EXCLUDED, "1");
  return true;
}
function enabled() {
  return allowed && !excluded && choice === "granted";
}
function update() {
  if (choices) choices.hidden = excluded || choice === "granted" || choice === "declined";
  if (controls) {
    controls.hidden = false;
    controls.querySelector('[data-consent-choice="accept"]').hidden = excluded;
  }
  if (status)
    status.textContent =
      excluded && choice !== "declined"
        ? "Analytics is off in this tab. Select Turn off analytics to exclude future visits in this browser."
        : choice === "granted"
          ? "Analytics is allowed for this browser."
          : choice === "declined"
            ? "Analytics is off."
            : "Analytics is off until you choose to allow it.";
}

function sanitizedEvent(event) {
  if (!event || !enabled() || !visit || !EVENTS.has(event.event)) return null;
  const name = event.event;
  const isClick = name === "website_app_store_click" || name === "$autocapture";
  const props = event.properties;
  if (isClick && !POSITIONS.has(props.cta_position)) return null;
  const sessionId = props.$session_id;
  if (name === "$pageleave") {
    // Never manufacture a new session just because a long-idle tab was closed.
    if (!viewing) return null;
    viewing = false;
    if (!props.$prev_pageview_id || !sessionId || sessionId !== activeSession(visit)) return null;
  }
  let diagnostics;
  if (name === "$web_vitals" || name === "$exception") {
    if (!sessionId || sessionId !== activeSession(visit)) return null;
    diagnostics = name === "$web_vitals" ? sanitizeVitals(props) : sanitizeError(props);
    if (!diagnostics) return null;
  } else {
    if (visit.sessionId && sessionId !== visit.sessionId) {
      // A click in a tab left open past the idle limit starts without the old campaign.
      visit.attribution = getAttribution(location.origin + location.pathname, "");
    }
    visit.sessionId = sessionId;
    visit.lastActivity = Date.now();
    safeSet("sessionStorage", SESSION, JSON.stringify(visit));
  }

  // Rebuild from the allowlist, including on unload. Never spread SDK properties.
  const path = pagePath(location.pathname);
  const { source, medium, campaign, referrer_host: referrer } = visit.attribution;
  const properties = {
    token,
    site: "tabletopledger.com",
    page_path: path,
    ...visit.attribution,
    ...diagnostics,
    distinct_id: visit.id,
    $session_id: sessionId,
    $pageview_id: props.$pageview_id,
    $host: location.hostname,
    $pathname: path,
    $current_url: location.origin + path,
    $geoip_disable: true,
    $process_person_profile: false,
  };
  if (referrer !== "none" && referrer !== "other") {
    properties.$referring_domain = referrer;
    properties.$referrer = "https://" + referrer + "/";
  }
  if (source !== "direct") properties.utm_source = source;
  if (medium !== "direct") properties.utm_medium = medium;
  if (campaign !== "none") properties.utm_campaign = campaign;
  if (name === "$pageleave") {
    properties.$prev_pageview_id = props.$prev_pageview_id;
    properties.$prev_pageview_pathname = path;
    properties.$prev_pageview_duration = props.$prev_pageview_duration;
  }
  if (isClick) properties.cta_position = props.cta_position;
  if (name === "$autocapture") properties.$event_type = "click";
  return { event: name, uuid: event.uuid, timestamp: event.timestamp, properties };
}

async function enable() {
  if (!enabled() || loading || viewing) return;
  loading = true;
  try {
    const { default: posthog } = await import("posthog-js/dist/module.no-external");
    if (!enabled()) return;
    visit = restoreVisit(storedVisit(), getAttribution(location.href, document.referrer));
    const bootstrap = { distinctID: visit.id, isIdentifiedID: false, sessionID: visit.sessionId };
    if (sdk) {
      // A restored document may have an older session or pre-withdrawal identity.
      sdk.reset({ resetDeviceID: true, bootstrap });
    } else {
      posthog.init(token, {
        api_host: "https://us.i.posthog.com",
        autocapture: false,
        capture_exceptions: false,
        capture_performance: false,
        capture_pageview: false,
        capture_pageleave: true,
        disable_session_recording: true,
        disable_surveys: true,
        disable_web_experiments: true,
        disable_external_dependency_loading: true,
        advanced_disable_feature_flags: true,
        advanced_disable_flags: true,
        advanced_disable_toolbar_metrics: true,
        disable_compression: true,
        disable_geoip: true,
        person_profiles: "never",
        persistence: "memory",
        disable_persistence: true,
        save_campaign_params: false,
        save_referrer: false,
        cross_subdomain_cookie: false,
        disable_scroll_properties: true,
        request_batching: false,
        bootstrap,
        before_send: sanitizedEvent,
      });
      sdk = posthog;
    }
    if (sdk.has_opted_out_capturing()) sdk.opt_in_capturing({ captureEventName: false });
    viewing = true;
    sdk.capture("$pageview", {}, { send_instantly: true });
    // Keep existing Product Analytics insights and their historical series intact.
    sdk.capture("website_page_view", {}, { send_instantly: true });
    stopErrors = startErrors((properties) => {
      if (!viewing || !enabled() || !visit || !activeSession(visit)) return;
      // Supply a synthetic exception to the native API. Never forward the original error.
      sdk.captureException(new Error("Website error"), {
        ...properties,
        ...sanitizeError(properties),
      });
    });
    stopVitals = startVitals((properties) => {
      // A final measurement can arrive just after the SDK's exit handler.
      if (!enabled() || !visit || !activeSession(visit)) return;
      sdk.capture("$web_vitals", properties, { send_instantly: true, transport: "sendBeacon" });
    });
  } catch (error) {
    viewing = false;
    console.warn("Ledger analytics unavailable", error);
  } finally {
    loading = false;
  }
}
function stop() {
  viewing = false;
  stopErrors?.();
  stopVitals?.();
  visit = null;
  safeRemove("sessionStorage", SESSION);
  if (!excluded) sdk?.opt_out_capturing();
}
function grant() {
  choice = "granted";
  safeSet("localStorage", CONSENT, GRANT);
  update();
  enable();
}
function decline() {
  choice = "declined";
  safeSet("localStorage", CONSENT, choice);
  stop();
  update();
}
for (const button of document.querySelectorAll("[data-consent-choice]"))
  button.addEventListener("click", () =>
    button.dataset.consentChoice === "accept" ? grant() : decline(),
  );
for (const button of document.querySelectorAll("[data-reset-consent]"))
  button.addEventListener("click", () => {
    if (excluded) {
      location.assign("/privacy#analytics");
      return;
    }
    choice = null;
    safeRemove("localStorage", CONSENT);
    stop();
    update();
    choices?.scrollIntoView({ block: "nearest" });
    choices?.querySelector("button")?.focus();
  });
for (const anchor of document.querySelectorAll("[data-app-store]"))
  anchor.addEventListener("click", () => {
    if (!viewing || !enabled()) return;
    const click = { cta_position: anchor.dataset.appStore };
    const options = { transport: "sendBeacon", send_instantly: true };
    sdk.capture("website_app_store_click", click, options);
    // Native bounce detection recognizes $autocapture. Signal only this known click,
    // without enabling broad DOM capture or sending text, attributes or destination.
    sdk.capture("$autocapture", click, options);
  });
window.addEventListener("storage", (event) => {
  if ((event.key === CONSENT || event.key === null) && event.newValue !== GRANT) {
    choice = readChoice();
    stop();
    update();
  }
});
window.addEventListener("pagehide", () => {
  stopErrors?.();
});
window.addEventListener("pageshow", (event) => {
  if (!event.persisted) return;
  // Storage events may have been missed while in the back/forward cache.
  choice = readChoice();
  excluded = excluded || excludeTab();
  update();
  if (enabled()) enable();
  else stop();
});
update();
if (enabled()) enable();
else safeRemove("sessionStorage", SESSION);
