export const storeLink = "https://apps.apple.com/us/app/tabletop-ledger/id6834838071";
export const campaignLink =
  "https://apps.apple.com/app/apple-store/id6834838071?pt=128994888&ct=Ledger%20Website&mt=8";
export const siteOrigin = "https://tabletopledger.com";
export const faqs = [
  [
    "What is Tabletop Ledger?",
    "Tabletop Ledger is a free board game journal for iPhone and iPad. Log plays, players, scores, winners, photos and notes, then revisit your games and share recaps with friends.",
  ],
  [
    "Do I need to create an account?",
    "No Tabletop Ledger account or sign-in is needed to log games. Private iCloud Sync is optional. Private session invitations use the Apple Account signed in to iCloud.",
  ],
  [
    "Is Tabletop Ledger free?",
    "Yes. Tabletop Ledger is currently a free download in the U.S. App Store.",
  ],
  [
    "Can I use it on my iPad?",
    "Yes. Tabletop Ledger supports iPhone and iPad running iOS or iPadOS 17 or later. On a larger iPad, you can browse your history alongside a selected session.",
  ],
  [
    "Can I log games without internet?",
    "Yes. Manual game entry and previously logged titles work offline. Online catalog suggestions, iCloud synchronization and private invitations need a connection.",
  ],
  [
    "Can I share game-night recaps with my friends?",
    "Yes. Share recap exports an image that you can send yourself. Invite to session lets selected people view a private read-only recap through iCloud. Accepting a recap does not automatically count the session in their stats.",
  ],
  [
    "Are my photos and notes private?",
    "Photos are excluded from private invitations by default. You can choose to share the entire gallery, including later additions. Notes and ratings stay private. Newer versions include score breakdowns when shown in the share preview; older totals-only recaps stay totals-only.",
  ],
  [
    "Does my journal sync between devices?",
    "Optional iCloud Sync keeps your journal available across your iPhone and iPad using the same Apple Account. You can keep logging without enabling it.",
  ],
];
export const guides = [
  {
    path: "/board-game-journal",
    tag: "01 / Keep the memory",
    title: "Board Game Journal for iPhone and iPad",
    heading: "A board game journal for nights worth remembering.",
    deck: "Save the final board, the scores and the story. The next time you play, you’ll have more than a vague memory and a group-chat photo.",
    desc: "Keep a board game journal on iPhone and iPad. Save photos, scores, notes and ratings, browse past sessions, and share game-night recaps.",
    image: "session",
    imageAlt:
      "Tabletop Ledger session for Forest Market with two winners, four scores, rating and a note.",
    caption: "A saved session in Tabletop Ledger, using example players.",
    sections: [
      {
        title: "What should you record after a board game?",
        body: "A useful play record starts with your game, the date and everyone at the table. Add the results and a small note about what happened. A photo of the final board can fill in details the score alone misses.",
        bullets: [
          "Game and date, plus any expansions played.",
          "Player names and optional scores, with winners marked separately.",
          "A rating, a brief note, and optional photos from the table.",
        ],
      },
      {
        title: "Log it before everyone packs up.",
        body: "Open Log a game and pick a suggested title, a familiar recent game, or type your own. Choose or add the players, record scores if you want, and select the winner or winners. Attach photos using the photo picker or camera, add an optional note, then save. Your journal doesn’t need an app account.",
        image: "search",
        imageAlt: "The real Log a game screen with game search suggestions and photo controls.",
      },
      {
        title: "The rematch starts with the last result.",
        body: "Open your History or All Sessions list to find that previous game. Revisit the session before you deal the cards again: the old scores, winners, your note and any photos are there together. Over time a casual evening becomes a record of the games and people you actually play with.",
        image: "sessions",
        imageAlt: "Tabletop Ledger All Sessions with a list of example board game plays.",
      },
    ],
    callout:
      "A small journal habit: add one line about a decision, a close finish or a surprising turn. The detail that seems obvious tonight may be the part you want to remember in a year.",
    links: [
      ["/shared-game-nights", "Share the record with your group"],
      ["/board-game-tracker", "Browse plays and track your history"],
    ],
  },
  {
    path: "/shared-game-nights",
    tag: "02 / Share the night",
    title: "Share Board Game Sessions with Friends",
    heading: "One person logs the game. Everyone remembers the night.",
    deck: "Share a result as an image or invite selected players into a private, read-only recap. Your friends can choose what counts in their own history.",
    desc: "Learn how to share a board game recap with friends in Tabletop Ledger, including image exports, private iCloud invitations and photo privacy.",
    image: "ipad-history-wide",
    wide: true,
    imageAlt:
      "iPad Tabletop Ledger history with a selected example session and Invite to session action.",
    caption: "A real iPad screen showing the selected session and invitation action.",
    sections: [
      {
        title: "Two ways to share, two different purposes.",
        body: "For a quick result in your group chat, open a saved session and choose Share recap in Session actions. Ledger exports an image; you pick the destination. For a recap a friend can open in Ledger, use Invite to session and choose the intended recipient using their Apple Account. Your friends need Ledger and iCloud access to view private invitations.",
        bullets: [
          "Image recap: send it in Messages, Mail or another app.",
          "Private invite: selected people accept a read-only recap in Ledger.",
          "Each person chooses whether an eligible play counts in their own statistics.",
        ],
      },
      {
        title: "What the recipient can see.",
        body: "A private recap includes the game, session date, displayed player names, final scores and winners. It is read-only. Ledger does not include the host’s notes, rating or saved player records. Newer versions include score breakdowns when shown in the share preview; older totals-only recaps stay totals-only. Recipients do not have to turn on full journal sync to receive invitations.",
      },
      {
        title: "Photos stay your choice.",
        body: "Private invitations exclude photos unless you enable the photo-sharing option. If you share the gallery, recipients may see all of its photos, including later additions. Review that choice before inviting guests. You can remove access or stop sharing the gallery, although copies saved outside Ledger cannot be recalled.",
      },
    ],
    callout:
      "Account-free logging is different from invite delivery: no Tabletop Ledger account is required, but private invitations use the Apple Account signed in to iCloud.",
    links: [
      ["/board-game-journal", "Keep your own game-night journal"],
      ["/privacy", "Understand website and app privacy"],
    ],
  },
  {
    path: "/board-game-tracker",
    tag: "03 / Your table over time",
    title: "Board Game Tracker for iPhone and iPad",
    heading: "Track the games you actually play.",
    deck: "Keep a chronological log of your plays, remember who was there, and see which games and friends fill your game nights.",
    desc: "Track board game plays and players, filter history, and see win rates and head-to-head results with Tabletop Ledger for iPhone and iPad.",
    image: "stats",
    imageAlt:
      "Example player Avery’s actual Tabletop Ledger stats screen showing games played, win rate and head-to-head.",
    caption: "Player statistics from the published iPhone app.",
    sections: [
      {
        title: "Build a play history in three steps.",
        body: "Choose your game, select players and record the result. Save optional date, expansions, scores, photos and notes alongside each play. Reusable players and recent titles save typing the next time those friends meet.",
        image: "ipad-editor-wide",
        wide: true,
        imageAlt:
          "Real iPad editor with game title, date, photos, scores, rating and notes fields.",
      },
      {
        title: "Find a specific play later.",
        body: "Use History and All Sessions to browse what you have recorded. Filter the list to narrow the search, then open an individual session to see the original result. iPad can present the list and detail side by side.",
        image: "sessions",
        imageAlt: "Actual All Sessions list with the filter button.",
      },
      {
        title: "Understand your win rate.",
        body: "Tabletop Ledger uses the winners you explicitly select. For personal win rate, a play with a recorded winner enters the denominator if that player participated; a no-winner session still counts as a game played but not as a decided result. Multiple selected winners each receive a win. Head-to-head statistics omit shared wins and undecided outcomes.",
        bullets: [
          "Example: three plays with recorded winners and one undecided play.",
          "Two wins in the three decided plays is a 67% win rate, with four games played.",
          "The result is about recorded participation, not inferred team assignments.",
        ],
      },
    ],
    callout:
      "This is a session tracker, not a collection inventory: start with the games you played and the friends who played them, rather than cataloging every box you own.",
    links: [
      ["/board-game-score-tracker", "How scores and ties work"],
      ["/board-game-journal", "Turn results into a journal"],
    ],
  },
  {
    path: "/board-game-score-tracker",
    tag: "04 / Score with care",
    title: "Board Game Score Tracker: Scores and Ties",
    heading: "Every point has a story.",
    deck: "Record one total, keep category-by-category scores, or just mark the winners. Tabletop Ledger lets you choose the scoring detail that fits your game.",
    desc: "Use Tabletop Ledger as a board game score tracker: save scores or scoring breakdowns, record multiple winners for ties and team games, and revisit results.",
    image: "session",
    imageAlt: "Actual Forest Market recap with Sam and Avery tied at 82, both marked as winners.",
    caption: "The published app showing a tied result with two explicit winners.",
    sections: [
      {
        title: "When the total is all you need.",
        body: "In Log a game, choose Single score and enter each player’s total if relevant. Scores are optional. Choose who won rather than relying on Ledger to infer the outcome: this also works when a lower score wins or when a game ends without a winner.",
      },
      {
        title: "When a score has several parts.",
        body: "Select Score breakdown while entering a play to keep categories rather than relying on a total alone. For example, a strategy game might award 24 points for cards, 17 for the board and 12 for objectives, totaling 53. Another player might score 26, 16 and 11, also totaling 53. Record the components, then mark both as winners if your rules declare a tie.",
        image: "ipad-editor-wide",
        wide: true,
        imageAlt: "Actual iPad score entry screen with Single score and Score breakdown controls.",
      },
      {
        title: "Ties, shared wins and cooperative games.",
        body: "Mark more than one winner for a tie or shared win, or leave the winner unrecorded if there was no decided outcome. A team game can be logged by selecting each member of the winning team; Ledger’s current statistics use those individual winner selections rather than inferring team membership. Private invited recaps show final displayed scores and, in supported versions, scoring breakdowns shown in the share preview.",
      },
    ],
    callout:
      "Example results: Sam 82 ✓ · Avery 82 ✓ · Morgan 74 · Jamie 68. Both Sam and Avery receive a win when both are marked winners.",
    links: [
      ["/board-game-tracker", "See how those results become statistics"],
      ["/shared-game-nights", "Share final scores privately"],
    ],
  },
  {
    path: "/alternatives/board-game-stats",
    tag: "05 / Choose your tool",
    title: "Tabletop Ledger vs Board Game Stats",
    heading: "A game-night journal or a detailed statistics toolkit?",
    deck: "Both apps help you keep track of plays. The better choice depends on whether your priority is an approachable memory journal or a deeper collection and analytics workflow.",
    desc: "A factual comparison of Tabletop Ledger and Board Game Stats for board game journaling, tracking scores, iCloud sync, collection management, and pricing.",
    image: "ipad-history-wide",
    wide: true,
    imageAlt: "Tabletop Ledger on iPad with play history beside a completed game session.",
    caption: "Tabletop Ledger’s journal-first layout, shown on iPad.",
    sections: [
      {
        title: "Compare the workflows.",
        body: "Tabletop Ledger is a free local-first journal for iPhone and iPad, with optional iCloud sync, photos, notes, flexible scoring and private iCloud recap invitations. Board Game Stats is a mature play and collection manager with additional capabilities, including BoardGameGeek synchronization, game-specific score sheets and detailed analysis. Neither is the only way to log plays, and Board Game Stats also supports photos and sharing.",
      },
      {
        title: "Which app fits the way you play?",
        body: "If your group wants a quick record of each evening with photos and personal notes, Ledger is a good starting point. If you care about your complete collection, game-specific score sheets, imports from BoardGameGeek, integrations, and more extensive statistics across years of plays, consider Board Game Stats. Existing collectors should consider their history and import needs before switching.",
      },
      {
        title: "Pricing and source verification.",
        body: "The U.S. Apple App Store showed Tabletop Ledger as free and Board Game Stats as $5.99 with optional in-app purchases on December 21, 2026. Pricing can change. This is Tabletop Ledger’s own comparison, not an independent ranking. Check the original product pages for current features.",
        sources: [
          [
            "Tabletop Ledger on the App Store",
            "https://apps.apple.com/us/app/tabletop-ledger/id6834838071",
          ],
          [
            "Board Game Stats on the App Store",
            "https://apps.apple.com/us/app/board-game-stats/id892542000",
          ],
          [
            "Board Game Stats official feature overview",
            "https://www.bgstatsapp.com/board-game-stats/",
          ],
        ],
      },
    ],
    callout:
      "Start with the job you want your app to do. A relaxed game night doesn’t need an advanced dashboard, but a serious collection tracker may benefit from one.",
    links: [
      ["/board-game-journal", "Explore the journal workflow"],
      ["/board-game-tracker", "See Ledger’s play tracking and statistics"],
    ],
  },
];
export const paths = ["/", ...guides.map((g) => g.path), "/privacy", "/support"];
