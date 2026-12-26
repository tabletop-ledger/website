// Keep the native PostHog numeric fields only. A metric object may also contain
// raw URLs, DOM nodes, resource names and interaction targets.
const names = ["LCP", "INP", "CLS"];
export function sanitizeVitals(properties) {
  const clean = {};
  for (const name of names) {
    const key = `$web_vitals_${name}_value`;
    const value = properties?.[key];
    if (Number.isFinite(value) && value >= 0 && value < 900_000) clean[key] = value;
  }
  return Object.keys(clean).length ? clean : null;
}

// web-vitals manages observers for the document lifetime, including BFCache
// restores. Register once. After withdrawal, wait for a new document before
// reporting again so buffered metrics cannot span a gap in consent.
let stop;
export function startVitals(report) {
  if (stop) return stop;
  stop = () => {
    report = null;
  };
  function measure({ name, value }) {
    if (!report) return;
    const properties = sanitizeVitals({ [`$web_vitals_${name}_value`]: value });
    if (properties) report(properties);
  }
  import("web-vitals")
    .then(({ onLCP, onINP, onCLS }) => {
      if (!report) return;
      onLCP(measure);
      onINP(measure);
      onCLS(measure);
    })
    .catch(() => {
      // A missing bundle or an unsupported performance API must not affect the site.
    });
  return stop;
}
