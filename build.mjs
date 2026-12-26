import { mkdir, writeFile, cp, rm } from "node:fs/promises";
import { join, dirname } from "node:path";
import { build } from "esbuild";
import { storeLink, campaignLink, siteOrigin, faqs, guides, paths } from "./src/content.mjs";

const out = "dist";
// Existing public PostHog browser ingestion token (phc_, not a private API key). Safe to expose per https://posthog.com/docs/privacy; value unchanged from public main.
const defaultToken = "phc_wJXNaQwUcPyxjb3ij7k8oZ5YaDcE8JkuJr6wVsYroxbE";
const token = process.env.POSTHOG_PROJECT_TOKEN || defaultToken;
const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const json = (s) => JSON.stringify(s).replace(/</g, "\\u003c");
function validStoreURL(value) {
  try {
    const url = new URL(value);
    if (
      url.protocol === "https:" &&
      url.hostname === "apps.apple.com" &&
      url.pathname.endsWith("/id6834838071")
    )
      return url.href;
  } catch {
    return storeLink;
  }
  return storeLink;
}
const ctaURL = validStoreURL(process.env.APP_STORE_CAMPAIGN_URL || campaignLink);
const asset = (n) => "/images/" + n + ".jpg";
const icon = (n) =>
  ({
    apple:
      '<svg aria-hidden="true" viewBox="0 0 24 24" width="23" height="23" fill="currentColor"><path d="M17.1 12.5c0-1.8.9-3.1 2.7-4.2-.9-1.4-2.3-2.2-4.1-2.3-1.7-.2-3.5 1-4.2 1s-2.2-1-3.5-1c-2.9.1-5.3 2.4-5.3 6.1 0 2.2.8 4.5 1.8 6 1 1.4 2 2.8 3.5 2.8 1.4 0 1.9-.9 3.7-.9 1.8 0 2.2.9 3.7.9s2.5-1.4 3.4-2.8c.9-1.4 1.3-2.7 1.3-2.8a4.5 4.5 0 0 1-3-4.8zM14.5 4.5c.8-.9 1.3-2 1.2-3.2-1.1.1-2.5.8-3.3 1.8-.7.8-1.4 2-1.2 3.1 1.2.1 2.5-.7 3.3-1.7z"/></svg>',
    arrow:
      '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15m-6-6 6 6-6 6"/></svg>',
    book: '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5C9 3.5 5.5 3.5 2 5v15c3.5-1.5 7-1.5 10 0 3-1.5 6.5-1.5 10 0V5c-3.5-1.5-7-1.5-10 0zm0 0v15"/><path d="m5 9 4 .5m-4 3 4 .5m6-3.5 4-.5m-4 4 4-.5"/></svg>',
    camera:
      '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/></svg>',
    group:
      '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="7" r="3"/><path d="M2 20v-3a7 7 0 0 1 14 0v3zM16 4a3 3 0 0 1 0 6m2 4a5 5 0 0 1 4 5v1h-3"/></svg>',
    chart:
      '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18M7 16v-4m5 4V8m5 8V4"/></svg>',
    cloud:
      '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M7 19h11a4 4 0 0 0 .4-8A6.5 6.5 0 0 0 6 9a5 5 0 0 0 1 10z"/><path d="m9 14 2 2 4-4"/></svg>',
    score:
      '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3h8v6a4 4 0 0 1-8 0V3zM8 5H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 3h8"/></svg>',
  })[n] || "";
const cta = (position = "guide", label = "Download free", small = false) =>
  '<a class="button primary ' +
  (small ? "button-small" : "") +
  '" data-app-store="' +
  position +
  '" href="' +
  escape(ctaURL) +
  '">' +
  icon("apple") +
  "<span>" +
  escape(label) +
  (small ? "" : "<small>on the App Store</small>") +
  "</span></a>";
const link = (href, label) =>
  '<a class="text-link" href="' + href + '">' + escape(label) + icon("arrow") + "</a>";
const shot = (name, alt, wide = false, caption = "", eager = false) =>
  '<figure class="' +
  (wide ? "screenshot wide" : "screenshot phone") +
  '"><img src="' +
  asset(name) +
  '" alt="' +
  escape(alt) +
  '" ' +
  (eager ? 'fetchpriority="high"' : 'loading="lazy"') +
  ' decoding="async" width="' +
  (wide ? "1200" : "824") +
  '" height="' +
  (wide ? "900" : "1792") +
  '">' +
  (caption ? "<figcaption>" + escape(caption) + "</figcaption>" : "") +
  "</figure>";
const routes = [
  ["/board-game-journal", "Journal"],
  ["/shared-game-nights", "Sharing"],
  ["/board-game-tracker", "Tracking"],
  ["/board-game-score-tracker", "Scoring"],
];
function nav(path) {
  return (
    '<header class="site-header"><div class="wrap header-row"><a class="brand" href="/" aria-label="Tabletop Ledger home"><img src="/images/app-icon.jpg" alt="" width="42" height="42"><span>Tabletop<span class="brand-accent"> Ledger</span></span></a><nav aria-label="Main navigation">' +
    routes
      .map(
        ([p, n]) =>
          '<a href="' + p + '"' + (path === p ? ' aria-current="page"' : "") + ">" + n + "</a>",
      )
      .join("") +
    "</nav>" +
    cta("nav", "Get the app", true) +
    "</div></header>"
  );
}
function footer() {
  return (
    '<footer class="footer"><div class="wrap footer-grid"><div><a class="brand" href="/"><img src="/images/app-icon.jpg" alt="" width="44" height="44"><span>Tabletop Ledger</span></a><p>A journal for the games you play and the people you play them with.</p>' +
    cta("footer", "Download free") +
    "</div><div><h3>Explore</h3>" +
    routes.map(([p, n]) => '<a href="' + p + '">' + n + "</a>").join("") +
    '<a href="/alternatives/board-game-stats">Compare Board Game Stats</a></div><div><h3>About</h3><a href="/support">Help &amp; support</a><a href="/privacy">Privacy policy</a><button class="footer-button" data-reset-consent type="button">Analytics choices</button><span class="fine-print">Free on the U.S. App Store<br>iPhone &amp; iPad · iOS 17+</span></div></div><div class="wrap footer-bottom">© 2026 Tabletop Ledger. Made for the love of game night.</div></footer>'
  );
}
function consent() {
  return '<aside class="consent" data-consent-banner hidden aria-label="Optional website analytics"><div><strong>Help us improve Ledger?</strong><p>Allow analytics to measure visits, time on site, App Store clicks, page performance and errors. No session replay or journal content. <a href="/privacy">Details</a></p></div><div class="consent-actions"><button type="button" class="button secondary" data-consent-choice="decline">No thanks</button><button type="button" class="button primary" data-consent-choice="accept">Allow analytics</button></div></aside>';
}
function metadata(path, title, desc, schemas, photo = "session") {
  const canonical = siteOrigin + path;
  return (
    '<!doctype html><html lang="en-US" data-posthog-token="' +
    escape(token) +
    '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    escape(title + " | Tabletop Ledger") +
    '</title><meta name="description" content="' +
    escape(desc) +
    '"><link rel="canonical" href="' +
    canonical +
    '"><meta name="theme-color" content="#f7f0e0"><meta name="robots" content="index,follow,max-image-preview:large"><link rel="icon" href="/images/app-icon.jpg"><link rel="apple-touch-icon" href="/images/app-icon.jpg"><meta property="og:type" content="website"><meta property="og:site_name" content="Tabletop Ledger"><meta property="og:title" content="' +
    escape(title) +
    '"><meta property="og:description" content="' +
    escape(desc) +
    '"><meta property="og:url" content="' +
    canonical +
    '"><meta property="og:image" content="' +
    siteOrigin +
    asset(photo) +
    '"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="' +
    escape(title) +
    '"><meta name="twitter:description" content="' +
    escape(desc) +
    '"><meta name="twitter:image" content="' +
    siteOrigin +
    asset(photo) +
    '"><link rel="stylesheet" href="/styles.css">' +
    schemas.map((s) => '<script type="application/ld+json">' + json(s) + "</script>").join("") +
    "</head>"
  );
}
const appSchema = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Tabletop Ledger",
  description: faqs[0][1],
  applicationCategory: "LifestyleApplication",
  operatingSystem: "iOS 17 or later, iPadOS 17 or later",
  url: siteOrigin,
  downloadUrl: storeLink,
  image: siteOrigin + asset("app-icon"),
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};
const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map(([q, a]) => ({
    "@type": "Question",
    name: q,
    acceptedAnswer: { "@type": "Answer", text: a },
  })),
};
const organization = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Tabletop Ledger",
  url: siteOrigin,
  logo: siteOrigin + asset("app-icon"),
  sameAs: [storeLink],
};
const webpage = (path, title, desc) => ({
  "@context": "https://schema.org",
  "@type": "WebPage",
  name: title,
  url: siteOrigin + path,
  description: desc,
  isPartOf: { "@type": "WebSite", name: "Tabletop Ledger", url: siteOrigin },
});
function render(path, title, desc, body, schemas = [], photo) {
  return (
    metadata(path, title, desc, [webpage(path, title, desc), ...schemas], photo) +
    '<body><a class="skip" href="#main">Skip to content</a>' +
    nav(path) +
    '<main id="main">' +
    body +
    "</main>" +
    footer() +
    consent() +
    '<script type="module" src="/assets/analytics.js"></script></body></html>'
  );
}
const feature = (symbol, title, copy, path, action) =>
  '<article class="feature"><span class="feature-icon">' +
  icon(symbol) +
  "</span><h3>" +
  escape(title) +
  "</h3><p>" +
  escape(copy) +
  "</p>" +
  link(path, action) +
  "</article>";
const bottomCTA = () =>
  '<section class="download-band"><div class="wrap download-row"><div><p class="eyebrow">A little habit. A lot of memories.</p><h2>Your next game night deserves a page.</h2><p>Free to download. No Tabletop Ledger account required.</p></div>' +
  cta("bottom", "Download free") +
  "</div></section>";
function home() {
  return (
    '<section class="hero"><div class="wrap hero-grid"><div class="hero-copy"><p class="eyebrow"><span class="dot"></span> The board game journal</p><h1>Remember every<br class="desktop-br"> game <em>night.</em></h1><p class="lead">One person logs the game. Everyone remembers the night.</p><p class="hero-body">Save the final scores, the friends who played, the photos and the little moments. Share a recap, then look up the result before your next rematch.</p><div class="hero-actions">' +
    cta("hero") +
    '<a class="button secondary" href="#sample">See a sample recap ' +
    icon("arrow") +
    '</a></div><div class="platform-line"><span>iPhone &amp; iPad</span><span>Free to download</span><span>No app account</span></div></div><div class="hero-visual"><div class="sun-disc"></div><div class="device-back">' +
    shot(
      "stats",
      "Avery’s actual player statistics, including win rate and head-to-head results.",
      false,
      "",
      true,
    ) +
    '</div><div class="device-front">' +
    shot(
      "session",
      "Saved Forest Market session with four scores, tied winners, a rating and a note.",
      false,
      "",
      true,
    ) +
    '</div><div class="hero-tag"><span class="tag-mark">' +
    icon("score") +
    '</span><div><strong>Two winners. One great night.</strong><small>Actual Ledger app screens · demo data</small></div></div></div></div><img class="forest-art" src="/images/forest.png" alt="" width="1290" height="495" aria-hidden="true"></section>' +
    '<section class="wrap feature-intro"><div class="section-heading"><div><p class="eyebrow">Made for the table</p><h2>More than a scorekeeper.</h2></div><p>Record what happened, remember how it felt, and build a history with the people you play with.</p></div><div class="features">' +
    [
      feature(
        "book",
        "Keep a game journal",
        "Log the date, game, players, scores and expansions. Add a rating, notes or photos when there’s more to the story.",
        "/board-game-journal",
        "Explore the journal",
      ),
      feature(
        "group",
        "Share with friends",
        "Send an image recap or privately invite the people you choose through iCloud.",
        "/shared-game-nights",
        "How sharing works",
      ),
      feature(
        "chart",
        "See the bigger picture",
        "Find past sessions and see games played, win rates and head-to-head results.",
        "/board-game-tracker",
        "Track your plays",
      ),
      feature(
        "score",
        "Record every result",
        "Keep individual scores or scoring breakdowns. Choose multiple winners for ties and shared wins.",
        "/board-game-score-tracker",
        "Explore scoring",
      ),
    ].join("") +
    "</div></section>" +
    '<section class="sample-section" id="sample"><div class="wrap sample-grid"><div class="sample-visual">' +
    shot(
      "session",
      "Published iPhone screen: Forest Market, four players, Sam and Avery tied at 82, five-star enjoyment and a note.",
      false,
      "Actual iPhone screenshot · fictional players.",
    ) +
    '</div><div class="sample-copy"><p class="eyebrow">A sample night</p><h2>All the details.<br>All in one place.</h2><p class="lead-short">Four friends. A close finish. A shared win.</p><p>In this example, Sam and Avery both finished at 82 points. Morgan and Jamie followed with 74 and 68. Ledger lets you mark both winners and keep the session rating and note alongside those results.</p><div class="memory-note"><span>THE LITTLE THINGS</span><p>“A shared win! The final market round came down to the last card.”</p></div><p>Next time Forest Market hits the table, reopen the session rather than hunting through old messages.</p>' +
    link("/board-game-journal", "See how to save a game night") +
    "</div></div></section>" +
    '<section class="wrap tablet-section"><div class="section-heading"><div><p class="eyebrow">Your journal, your way</p><h2>A bigger view on iPad.</h2></div><p>Browse your history and the session side by side on a larger screen. Turn on optional iCloud Sync to keep your journal available on your devices.</p></div><div class="tablet-frame">' +
    shot(
      "ipad-history-wide",
      "Actual iPad interface with forest header, recent sessions, selected Copper Canopy result and invitation action.",
      true,
      "Actual iPad screenshot · demo data.",
    ) +
    '</div><div class="privacy-strip"><span class="feature-icon">' +
    icon("cloud") +
    "</span><div><h3>Local first. Private by choice.</h3><p>Log without an app account. Manual entry works offline. iCloud sync is optional, and private invitations use your Apple Account.</p></div>" +
    link("/shared-game-nights", "Learn about private sharing") +
    "</div></section>" +
    '<section class="wrap guides-section"><p class="eyebrow">Game night guides</p><h2>Make the most of your ledger.</h2><div class="guide-list">' +
    guides
      .map(
        (g) =>
          '<a href="' +
          g.path +
          '"><span><small>' +
          escape(g.tag) +
          "</small><strong>" +
          escape(g.title) +
          "</strong></span>" +
          icon("arrow") +
          "</a>",
      )
      .join("") +
    "</div></section>" +
    '<section class="faq-section"><div class="wrap faq-grid"><div><p class="eyebrow">Good to know</p><h2>Frequently asked questions.</h2><p>Everything you need to know before your first play.</p></div><div class="faq-list">' +
    faqs
      .map(
        ([q, a]) =>
          "<details><summary>" + escape(q) + "</summary><p>" + escape(a) + "</p></details>",
      )
      .join("") +
    "</div></div></section>" +
    bottomCTA()
  );
}
function guidePage(g) {
  const first =
    '<section class="guide-hero wrap"><div><a class="crumb" href="/">Home</a><p class="eyebrow">' +
    escape(g.tag) +
    "</p><h1>" +
    escape(g.heading) +
    '</h1><p class="lead">' +
    escape(g.deck) +
    '</p><div class="hero-actions">' +
    cta("guide") +
    '</div></div><div class="guide-figure">' +
    shot(g.image, g.imageAlt, g.wide, g.caption, true) +
    "</div></section>";
  const sections = g.sections
    .map(
      (s, i) =>
        '<section class="article-section' +
        (s.image ? " with-shot" : "") +
        '" id="step-' +
        (i + 1) +
        '"><div><h2>' +
        escape(s.title) +
        "</h2><p>" +
        escape(s.body) +
        "</p>" +
        (s.bullets
          ? "<ul>" + s.bullets.map((b) => "<li>" + escape(b) + "</li>").join("") + "</ul>"
          : "") +
        (s.sources
          ? '<ul class="sources">' +
            s.sources
              .map(([t, u]) => '<li><a href="' + escape(u) + '">' + escape(t) + "</a></li>")
              .join("") +
            "</ul>"
          : "") +
        "</div>" +
        (s.image ? shot(s.image, s.imageAlt, s.wide) : "") +
        "</section>",
    )
    .join("");
  return (
    first +
    '<div class="article-body wrap">' +
    sections +
    '<aside class="article-callout"><span class="feature-icon">' +
    icon("book") +
    "</span><p>" +
    escape(g.callout) +
    '</p></aside><section class="related"><h2>Continue exploring</h2>' +
    g.links.map(([href, label]) => link(href, label)).join("") +
    "</section></div>" +
    bottomCTA()
  );
}
function simple(path) {
  if (path === "/privacy")
    return '<section class="wrap simple"><a class="crumb" href="/">Home</a><p class="eyebrow">Your choices</p><h1>Privacy policy.</h1><p class="lead">How Tabletop Ledger handles information in the app and on this website. Updated December 25, 2026.</p><h2>The iPhone and iPad app</h2><p>Features vary by app version. This section explains the current app and newer supported features, where available.</p><p>Tabletop Ledger stores game titles, selected expansions, session dates, player names, scores, ratings, notes and photos in your journal on your device. You can log sessions without signing in to Tabletop Ledger. Your iOS backup settings control whether the journal is included in device backups. Optional iCloud Sync, if enabled, keeps sessions, photos, saved players and private player links in the private CloudKit database of your Apple Account. It does not make your journal public. Turning sync off retains both local and existing cloud copies; syncing pauses if you sign out or change Apple Accounts. The app does not send journal content to its analytics provider.</p><p>Recent game suggestions come from your journal on this device. When you pause while typing a game name, Ledger trims the search text. If at least two characters remain, Ledger sends that text to our protected catalog service, which requests suggestions from <a href="https://theboardgamedb.com/">The Board Game Database</a>. The service uses app attestation to verify requests and may temporarily reuse catalog results to reduce requests. Our server receives your connection IP address when handling the request. Older app versions may make catalog requests differently. Selecting a catalog game saves its ID and publication year, when available, with the title in your journal. You can always save a typed title offline.</p><p>When you select a catalog game or a linked recent game, Ledger uses its catalog ID to request expansion choices through the catalog service. Opening <strong>Expansions played</strong> for a previously linked game can also trigger this request. Ledger saves the names and available IDs of the expansions you select with the session. You can add expansions by name for any game. Ledger never sends manually entered expansion names to the catalog. If you enable iCloud Sync, your choices sync with the rest of the session.</p><p>You can attach a photo you select from the system photo picker or grant camera permission to take one. You can remove an attached photo by editing the session. If you share a recap, you choose where to send it and whether it includes the photo.</p><h3>Private sharing and Inbox</h3><p>Private session invitations use the Apple Account signed in to iCloud. After accepting, people you invite can see the game title, session date, displayed names, final scores and winner flags shown in your preview. Newer versions also support category names and scores when shown in the share preview. Older totals-only recaps do not expose a score breakdown. Invitations that previously showed only totals keep showing only totals when refreshed. Notes, ratings, expansions and saved player records stay private. Photos are excluded by default. If you enable <strong>Include all photos</strong>, everyone who accepts can view the full gallery for that session, including photos you save later. Choosing a main image does not limit what you share.</p><p>When you use Ledger with iCloud, Inbox works even with journal sync off. Ledger stores a private decryption key in your private iCloud database and a public encryption key on your CloudKit user record. When you create a private invitation, the recipient may see it in Inbox before you send a message. Their device can show your name from iCloud and the invitation time before acceptance.</p><p>To deliver an invitation, Ledger puts an encrypted link and a routing number that multiple accounts can share in the app’s public CloudKit database. Other authenticated users can read those fields and CloudKit metadata such as the sender’s app-specific user identifier and the creation time. The link is encrypted for the invited account. The sender’s app removes the encrypted link when it detects acceptance or withdrawal. Ledger stores read status on the recipient’s device. Inbox does not request notification permission.</p><p>You can remove individual photos from the session, stop sharing the gallery under <strong>Photo sharing</strong>, or open <strong>Invite to session</strong> and tap a current recipient to remove access. Earlier Apple-managed invitations retain separate <strong>Manage access</strong> and photo controls. When the change syncs, Ledger clears affected photos from the viewer’s in-memory cache. A disconnected device may still display previously downloaded photos until it reconnects. Screenshots and copies kept outside Ledger cannot be recalled.</p><p>When you create invitations, Ledger uses your selected sharing connections or sends the Apple Account email addresses you enter to iCloud to identify the invited accounts. Ledger stores the recipient list and assignments in your private iCloud database. Each guest gets a separate invitation and can see only their own suggestion. Changing a suggestion requires that guest to confirm again before the play counts.</p><p>If you suggest a player when inviting someone, the recap can include the suggested row and an identifier specific to that invitation. Accepting alone leaves the recipient’s stats unchanged. If you receive a suggestion, you can confirm or decline. Ledger stores your decision and identifiers for any matching entries you reviewed in your private iCloud database, even when journal sync is off. The sender cannot see your choice. Ledger does not match players by contact or name.</p><p>If you ask the host to match you to a player, Ledger sends encrypted references to the session and row through Inbox. The host can see your iCloud display name when available and the row you selected. The public CloudKit database stores a routing number, sender metadata and copies encrypted for the host and your own devices. Your app clears the encrypted request when you withdraw or when it receives the host’s answer. If you lose access first, the encrypted request may remain. The recap includes available rows and responses under invitation-specific identifiers. Approval applies only to that session. Your choice about counting the play stays private.</p><p>Each player row has an identifier specific to the share. You can privately link a row to a player in your journal. Ledger saves the link on your device and syncs it with your saved players if you turn on iCloud Sync. The owner and other recipients cannot see your links. Removing a link leaves the saved player in your journal.</p><p>Sharing connections are optional. After you accept an invitation, the sender can ask to remember you as a particular player. Only you can accept that separate private iCloud invitation. Once you confirm your suggested player, you can also ask the sender to remember you. Only the sender can approve that request. The other person may see your name from iCloud. The player’s saved ID stays in the sender’s private iCloud data. Ledger remembers dismissed and completed suggestions using an opaque identifier on your device and in your private iCloud data. Ledger does not use address book identifiers, names or phone numbers to discover connections or check who installed the app.</p><p>To deliver a guest’s request or a reply declining a sender’s request, Ledger stores encrypted request identifiers in the app’s public CloudKit database. Other authenticated users can read the encrypted data and CloudKit metadata such as the guest’s app-specific user identifier and timestamps. This record can remain after a request ends. It contains no session details or participation choice. Withdrawing a request or disconnecting as a guest clears the active request identifier. The sender’s reply to a guest request adds an opaque confirmation code to the shared recap. Declining a request clears the pending action on refresh.</p><p>If you decline a sender’s request, Ledger saves that choice in your private iCloud database. If delivery of the encrypted reply is interrupted, the replying device can send a receipt with a random-looking identifier in the app’s public CloudKit database. Other authenticated users may see the identifier and CloudKit metadata such as your app-specific user identifier and the creation time. The receipt contains no names, session details or invitation link. Your device retries delivery and removes the receipt when it sees that the request is gone. The sender gets no separate notification.</p><p>Picking a connected player never sends an invitation. You choose whether to create one for each session. Either person can disconnect in <strong>Me → Settings → Sharing connections</strong> without changing stats or existing session access. To revoke access, open <strong>Invite to session</strong> on the saved session.</p><h3>Optional app analytics and diagnostics</h3><p>Usage analytics and diagnostics are optional and off by default. If you agree to share them, we use PostHog to measure app launches, screen visits and feature use, and diagnose errors and crashes.</p><p>In versions that support these events, if you opt in, we also record whether iCloud Sync is turned on and whether you’ve ever changed your display name on this device. Ledger remembers a successful change locally, even if you change the name back to “Me” or analytics is off. When you opt in later, Ledger sends the current setting and this history flag. If an older installation can’t tell whether you changed your name, it reports “unknown.” We never send your display name, Apple Account or iCloud identifiers to PostHog.</p><p>Depending on your app version, if you opt in, each new save tells us whether you used Play Again or a scoring breakdown, how you entered the game name and whether you linked it to a catalog. For typed names, we record whether suggestions appeared, the search found no games, the service was unavailable or rate limited, or the search never started or finished. We also record the catalog provider and whether results came from the app’s cache.</p><p>In versions with expanded analytics, we also count draft starts, the stage where you discard a draft, catalog search outcomes when you save or discard, how you add expansions, types of filters applied and responses to feature prompts. For sharing, we count invitation creation, completed share actions, acceptance attempts and broad failure categories, received recap views, changes to whether a recap counts in stats and actions on sharing and player requests. We may record which part of the app you used. We don’t send the destination, recipient, invitation link, session ID or shared content to PostHog. Depending on your app version, PostHog may associate activity using an anonymous installation identifier. Newer versions with installation-level log correlation create a pseudonymous profile using a randomly generated installation ID to associate actions, errors and logs from that installation. We don’t use that identifier to identify you or link your activity across devices. Diagnostics can include app and OS versions, stack traces, and limited operational logs. PostHog receives no search text, game titles, expansion names or IDs, catalog identifiers, suggestion names, player names, contacts, scores, ratings, notes or photos. We disable geographic enrichment; PostHog can see the connection’s IP address in transit and is configured to discard it. We do not use this data to follow you across other companies’ apps or sites.</p><p>Session replay is not enabled. You can stop future collection by opening <strong>Me → Settings → Privacy</strong> and turning off <strong>Share usage analytics</strong>. This does not remove events already sent. Contact <a href="mailto:hello@luis.app">hello@luis.app</a> with privacy questions.</p><h3>Catalog service diagnostics</h3><p>Our server separately uses PostHog to monitor catalog cache outcomes, including the kind of lookup and whether it was a hit, miss or error. These events use a shared service identifier, not an identifier for you or your device. They do not include search text, game IDs, journal content or your IP address. This monitoring is separate from optional in-app usage analytics.</p><h3>Your choices and removing data</h3><p>To remove a session or photo, delete it in Ledger; with iCloud Sync enabled, deletions sync to the other devices using the same Apple Account. Turning sync off or deleting the app removes neither the existing iCloud journal nor data in device backups. Manage those separately in your Apple Account and device settings. Revoke private recap access separately using the session’s invitation controls; recipients may have saved copies outside Ledger. Removing a shared recap from your own view does not delete the host’s journal. Contact hello@luis.app with questions about access or deletion of information sent to our services.</p><h2>Optional website analytics</h2><p>We use PostHog only if you choose to allow website analytics. We record page visits and exits, their timing, clicks on App Store links, and a limited set of campaign categories and referring domains. This helps us estimate visit length and how often people leave after viewing one page.</p><p>To find slow or broken pages, we measure loading speed, responsiveness and unexpected layout shifts. These measurements can include the initial page load. We report groups of script errors and failed resource loads. Reports can include a known file name and the line and column of an error in our analytics script. We exclude original error messages, raw stack traces, form values and details about which elements you interact with.</p><p>We do not record other clicks, page text, full URL queries, exact referrer paths, journal data or session replays. Geographic enrichment is disabled. PostHog can see your IP address in transit.</p><p>We store your choice in this browser. Internal and test links can set a flag in tab storage to keep analytics off for that tab. After you opt in, tab storage keeps a random visitor ID, a temporary session ID, the last activity time and limited information about how the visit started. We use a random pageview ID to match each page visit with its exit. A session expires after 30 minutes of inactivity or 24 hours in total. We do not link website visits to your app installation or track you across other companies’ sites. Turning off analytics stops future website events and clears the saved visit information. Previously sent events remain in PostHog.</p><div class="privacy-card" id="analytics" data-privacy-controls hidden><h3>Manage website analytics</h3><p data-privacy-status>Analytics is off until you choose to allow it.</p><div class="consent-actions"><button class="button secondary" data-consent-choice="decline">Turn off analytics</button><button class="button primary" data-consent-choice="accept">Allow analytics</button></div></div><h2>App Store links</h2><p>Download links may contain a campaign identifier shared by visitors to this website. Apple reports some campaign downloads in aggregate; this does not tell us which individual website visitor installed the app. Visiting Apple’s site is subject to Apple’s privacy practices.</p><h2>Hosting and support</h2><p>The website is hosted by Vercel, which processes requests to deliver and protect the site. If you contact support, we use the information you choose to send to respond. The legacy support tracker is public, so do not post private information there.</p><h2>Questions</h2><p>Contact <a href="mailto:hello@luis.app">hello@luis.app</a> with privacy or data questions.</p></section>';
  return (
    '<section class="wrap simple"><a class="crumb" href="/">Home</a><p class="eyebrow">Help &amp; support</p><h1>Need a hand with Tabletop Ledger?</h1><p class="lead">We want your game nights to stay simple.</p><p>For help with logging, scoring, iCloud or private invitations, email <a href="mailto:hello@luis.app">hello@luis.app</a>. Include your device model, app version, what you were trying to do, and any error you saw. Please don’t send private journal content or Apple Account credentials.</p><div class="related"><h2>Common questions</h2>' +
    link("/board-game-journal", "Logging photos, notes and games") +
    link("/shared-game-nights", "Sending and accepting private recaps") +
    link("/privacy", "Privacy and analytics choices") +
    "</div>" +
    cta("guide") +
    "</section>"
  );
}
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp("public", out, { recursive: true });
await cp("src/styles.css", join(out, "styles.css"));
await build({
  entryPoints: ["src/analytics.js"],
  bundle: true,
  format: "esm",
  splitting: true,
  minify: true,
  outdir: join(out, "assets"),
  target: ["es2020"],
  logLevel: "warning",
});
async function save(path, content) {
  const dest = join(out, path === "/" ? "index.html" : path.slice(1) + ".html");
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, content);
}
await save(
  "/",
  render(
    "/",
    "Remember Every Game Night — Board Game Journal",
    "Remember every game night with Tabletop Ledger, a free board game journal, score tracker and private recap sharing app for iPhone and iPad.",
    home(),
    [organization, appSchema, faqSchema],
  ),
);
for (const guide of guides)
  await save(
    guide.path,
    render(guide.path, guide.title, guide.desc, guidePage(guide), [], guide.image),
  );
await save(
  "/privacy",
  render(
    "/privacy",
    "Privacy Policy",
    "Read how Tabletop Ledger handles journal data, iCloud sharing, optional app and website analytics, and privacy choices.",
    simple("/privacy"),
  ),
);
await save(
  "/support",
  render(
    "/support",
    "Help and Support",
    "Contact Tabletop Ledger support and learn how game logging, scoring, privacy and sharing work.",
    simple("/support"),
  ),
);
await writeFile(
  join(out, "sitemap.xml"),
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    paths.map((p) => "<url><loc>" + siteOrigin + p + "</loc></url>").join("") +
    "</urlset>",
);
await writeFile(
  join(out, "robots.txt"),
  "User-agent: OAI-SearchBot\nAllow: /\n\nUser-agent: *\nAllow: /\nSitemap: " +
    siteOrigin +
    "/sitemap.xml\n",
);
await writeFile(
  join(out, "404.html"),
  render(
    "/404",
    "Page not found",
    "This page no longer exists.",
    '<section class="wrap simple"><h1>That page is missing.</h1><p>Return to the <a href="/">Tabletop Ledger homepage</a> to explore our game-night guides.</p></section>',
  ).replace("index,follow,max-image-preview:large", "noindex,follow"),
);
console.log("Built " + paths.length + " crawlable pages and sitemap.");
