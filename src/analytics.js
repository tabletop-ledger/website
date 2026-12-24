import { getAttribution, validateStoredAttribution, pagePath } from "./attribution.mjs";
const CONSENT = "ledger-website-analytics-v1";
const SESSION = "ledger-website-visit-v1";
const canonicalHost = /^(www\.)?tabletopledger\.com$/;
const token = document.documentElement.dataset.posthogToken;
const allowed = canonicalHost.test(location.hostname) && !!token;
const choices = document.querySelector("[data-consent-banner]");
const controls = document.querySelector("[data-privacy-controls]");
const status = document.querySelector("[data-privacy-status]");
const fresh = getAttribution(location.href, document.referrer);
let choice = safeRead("localStorage", CONSENT),
  sdk,
  started = false,
  visit;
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
function getVisit() {
  let old;
  try {
    old = JSON.parse(safeRead("sessionStorage", SESSION) || "null");
  } catch {
    old = null;
  }
  const attribution = validateStoredAttribution(old?.attribution);
  if (
    attribution &&
    typeof old?.id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(old.id)
  )
    return { id: old.id, attribution };
  const v = { id: crypto.randomUUID(), attribution: fresh };
  safeSet("sessionStorage", SESSION, JSON.stringify(v));
  return v;
}
function update() {
  if (choices) choices.hidden = choice === "granted" || choice === "declined";
  if (controls) controls.hidden = false;
  if (status)
    status.textContent =
      choice === "granted"
        ? "Analytics is allowed for this browser."
        : choice === "declined"
          ? "Analytics is off."
          : "Analytics is off until you choose to allow it.";
}
const POSITIONS = new Set(["nav", "hero", "sample", "features", "guide", "footer", "bottom"]);
function sanitizedEvent(event) {
  if (
    !event ||
    choice !== "granted" ||
    !visit ||
    !["website_page_view", "website_app_store_click"].includes(event.event)
  )
    return null;
  const props = {
    token,
    site: "tabletopledger.com",
    page_path: pagePath(location.pathname),
    ...visit.attribution,
    distinct_id: visit.id,
    $geoip_disable: true,
    $process_person_profile: false,
  };
  if (event.event === "website_app_store_click")
    props.cta_position = POSITIONS.has(event.properties?.cta_position)
      ? event.properties.cta_position
      : "guide";
  return { event: event.event, uuid: event.uuid, timestamp: event.timestamp, properties: props };
}
async function enable() {
  if (!allowed || choice !== "granted" || started) return;
  started = true;
  visit = getVisit();
  try {
    const { default: posthog } = await import("posthog-js/dist/module.no-external");
    if (choice !== "granted") {
      started = false;
      return;
    }
    sdk = posthog;
    sdk.init(token, {
      api_host: "https://us.i.posthog.com",
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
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
      bootstrap: { distinctID: visit.id, isIdentifiedID: false },
      before_send: sanitizedEvent,
    });
    if (choice !== "granted") return;
    sdk.capture("website_page_view", {}, { send_instantly: true });
  } catch (error) {
    console.warn("Ledger analytics unavailable", error);
    started = false;
    sdk = null;
  }
}
function grant() {
  choice = "granted";
  safeSet("localStorage", CONSENT, choice);
  update();
  if (sdk) {
    visit = getVisit();
    sdk.opt_in_capturing({ captureEventName: false });
    sdk.capture("website_page_view", {}, { send_instantly: true });
  } else enable();
}
function decline() {
  choice = "declined";
  safeSet("localStorage", CONSENT, choice);
  safeRemove("sessionStorage", SESSION);
  visit = null;
  if (sdk) sdk.opt_out_capturing({ clear_persistence: true });
  update();
}
for (const button of document.querySelectorAll("[data-consent-choice]"))
  button.addEventListener("click", () =>
    button.dataset.consentChoice === "accept" ? grant() : decline(),
  );
for (const button of document.querySelectorAll("[data-reset-consent]"))
  button.addEventListener("click", () => {
    choice = null;
    safeRemove("localStorage", CONSENT);
    safeRemove("sessionStorage", SESSION);
    visit = null;
    if (sdk) sdk.opt_out_capturing({ clear_persistence: true });
    update();
    choices?.scrollIntoView({ block: "nearest" });
    choices?.querySelector("button")?.focus();
  });
for (const anchor of document.querySelectorAll("[data-app-store]"))
  anchor.addEventListener("click", () => {
    if (sdk && choice === "granted" && visit)
      sdk.capture(
        "website_app_store_click",
        { cta_position: anchor.dataset.appStore },
        { transport: "sendBeacon", send_instantly: true },
      );
  });
window.addEventListener("storage", (event) => {
  if (event.key === CONSENT && event.newValue !== "granted") {
    choice = event.newValue;
    safeRemove("sessionStorage", SESSION);
    visit = null;
    if (sdk) sdk.opt_out_capturing({ clear_persistence: true });
    update();
  }
});
update();
if (choice === "granted") enable();
