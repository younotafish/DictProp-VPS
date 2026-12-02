# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Ownership

Always treat yourself as owning this project. Whenever you find something suboptimal while working on or running any part of it, you have the authority to correct it.

## What This Is

DictProp is an AI-powered vocabulary learning web app for English learners. Users search words/phrases, get AI-generated analysis (definitions, etymology, mnemonics, examples), and review them with spaced repetition.

**This is the VPS fork** — self-hosted on a personal VPS with Hono + SQLite, replacing the original Firebase version. The Firebase version at dictpropstore.web.app continues running untouched.

- **Domain**: https://dictprop.online (Caddy reverse proxy with auto-HTTPS)
- **VPS**: 107.152.47.101, Ubuntu 22.04, 2 vCPUs, 2GB RAM, 60GB SSD, Docker
- **GitHub**: github.com/younotafish/DictProp-VPS (public)

## CRITICAL: Network & Environment Constraints

### System-level firewall blocks outbound from Node.js
- `ssh`, `node` native `fetch`, and direct TCP connections to external IPs are **blocked** by a system-level firewall (not network-level — persists across WiFi networks)
- `curl` works because it goes through the corporate HTTP proxy at `localhost:10054`
- **ALL outbound HTTP in server code MUST use `proxyFetch()`** from `server/src/proxy-fetch.ts` — NEVER use native `fetch()` in server routes
- The proxy is auto-detected from `HTTPS_PROXY` env var; on VPS (no proxy) it falls back to native fetch

### Cannot SSH to VPS from Claude Code
- SSH, SCP, rsync to `107.152.47.101` are all blocked
- **GitHub is the bridge**: push code → GitHub Actions deploys to VPS automatically
- NEVER attempt `ssh`, `scp`, or `rsync` to the VPS — it will always fail with EPERM

### Automated verification
- `npm run check` runs strict client/server type checks, ESLint with no warnings allowed, Node tests, both builds, the bundle budget, and service-worker syntax validation
- Keep curl-based production-server smoke tests for route/header behavior (see Local Verification below)
- Browser-driven testing isn't viable here anyway: Chromium headless shell segfaults (SIGSEGV) on this macOS machine

## Deploy Flow (Fully Automated)

```bash
# 1. Make changes, test locally
# 2. Commit and push:
git add <files> && git commit -m "description" && git push vps main

# 3. GitHub Actions (.github/workflows/deploy.yml) runs three jobs, ~5 minutes in all:
#    - verify: npm run check
#    - build-image: builds the multi-stage Dockerfile and pushes ghcr.io/younotafish/dictprop-vps:<sha>
#    - deploy: SSHs into the VPS (host key pinned), backs up the database, pulls that image and swaps it in;
#      if the new container fails its health check, the previous image comes back
```

- A run deploys exactly its own commit, and only a commit on main. A run for a commit production already contains changes nothing, so rerunning an old run can't roll production back: a rollback is a revert commit.
- After a healthy release the deploy removes the images no release runs. It never prunes the BuildKit cache while the app is live.
- `check.yml` runs the same `npm run check` for pull requests only, since the deploy's verify job covers every push to main.
- `dependency-audit.yml` runs `npm audit --omit=dev --audit-level=high` in `server/` every Monday at 06:17 UTC (or by hand). It fails, emailing the owner, while a high or critical advisory is open. It is not part of the deploy gate.
- `recover-production.yml` restarts the app container and waits for its health check. `diagnose-production.yml` prints the disk, the database's storage counters, duplicate saved sentences, Today's theme coverage (how much of the library the sweep has sorted, and how recently) and what its units have to review, the study signals collected, Docker storage and the containers, all read-only. Its log is public, so it prints counts and ids only.

To check deploy status:
```bash
/Users/cjs/DictProp-VPS/.tools/gh run list --repo younotafish/DictProp-VPS --limit 1
/Users/cjs/DictProp-VPS/.tools/gh run view <RUN_ID> --repo younotafish/DictProp-VPS     # lists the job IDs
/Users/cjs/DictProp-VPS/.tools/gh api repos/younotafish/DictProp-VPS/actions/jobs/<JOB_ID>/logs
```
`run view --log` prints nothing from this sandbox, so fetch a job's log through the API instead.

**IMPORTANT**: The git remote for VPS is named `vps`, not `origin`. Use `git push vps main`.
- `origin` = git@github.com:younotafish/DictProp.git (old Firebase repo, do NOT push here)
- `vps` = https://github.com/younotafish/DictProp-VPS.git (VPS fork)

### GitHub CLI
- Located at `/Users/cjs/DictProp-VPS/.tools/gh` (not on PATH; `.tools/` is ignored, so the binary stays out of the public repo's history)
- Authenticated as `younotafish` with `workflow` scope
- Use for: checking deploy status, managing secrets, repo operations

## Development Setup

Two processes needed locally:

```bash
# Terminal 1: Backend (port 3001)
cd server && npm run dev

# Terminal 2: Frontend (port 3000, proxies /api → 3001)
npm run dev
```

Open http://localhost:3000. Vite proxies `/api/*` to the Hono backend.

### Local Verification

After making changes, verify with curl-based tests:
```bash
# Start both servers, then:
curl http://localhost:3001/api/health                    # Backend alive
curl http://localhost:3001/api/items | python3 -c "..."  # Items count
curl -X POST http://localhost:3001/api/analyze ...       # AI search works
```

## Commands

```bash
# Frontend
npm run dev              # Vite dev server (port 3000)
npm run build            # Production build to dist/
npm test                 # Tests in test/: client, contract, offline-script and workflow tests
npm run lint             # ESLint over client, server, scripts and tests; any warning fails it (part of check)
npm run check            # Full release gate: both type checks, lint, both test suites, both builds, bundle budget

# Server (run from server/ directory)
npm run dev              # Hono dev server with hot reload (port 3001)
npm run build            # TypeScript compile of src/ to server/dist/ (tsconfig.build.json)
npm test                 # Tests in server/test/
npx tsc --noEmit         # Server type-check of src/ and test/ (frontend: npm run typecheck)

# Deploy
git push vps main        # Triggers GitHub Actions → auto-deploy to VPS

# Check deploy status
/Users/cjs/DictProp-VPS/.tools/gh run list --repo younotafish/DictProp-VPS --limit 1
```

### IMPORTANT: Type-checking
- Server: `cd server && npx tsc --noEmit`
- Frontend: `npm run typecheck` (strict) plus `npm run build`

### Tests
- `test/` (root TypeScript program): `client/` for client modules, `contracts/` for client-server agreements, `offline/` for `scripts/offline`, `workflows/` for workflows, deploy files and configuration. `server/test/` (server program, NodeNext) holds the tests that import `server/src` and no client module; a test that imports client code can't live there, because NodeNext rejects the client's extensionless imports.
- Both test scripts preload `test/support/isolated-env.ts`: every test process gets its own `DATA_DIR` and temp folder, and never sees the repo `.env`, the real GitHub CLI, the bridge key or the proxy. Run one file the same way: `npx tsx --import ./test/support/isolated-env.ts --test test/client/sync.test.ts`, or from `server/`, `npx tsx --import ../test/support/isolated-env.ts --test test/db.test.ts`.
- Shared helpers live in `test/support/` and `server/test/support/`; resolve repository paths through their `paths.ts`, never from the working directory.

## Project Structure

```
├── App.tsx                    # Root component (~500 lines): wires the hooks to screens, overlays and toasts
├── types.ts                   # StoredItem, VocabCard, SearchResult, SRS types
├── services/
│   ├── api/                   # The server API by domain: library, images, ai, tts, comparisons, essays, JSON import
│   ├── auth.ts                # Client auth helpers (calls /api/auth/*)
│   ├── idb.ts                 # Opens PopDictDB; libraryStore.ts (per-item records, folding older builds' stores) and
│   │                          #   imageStore.ts (pictures) are the two stores in it
│   ├── sync.ts                # mergeDatasets() for local↔server conflict resolution
│   ├── srsAlgorithm.ts        # Deterministic FSRS v6 + lazy legacy migration
│   ├── reviewQueue.ts         # Durable idempotent review outbox (one localStorage key per review)
│   ├── refusedReviews.ts      # Reviews the server refused, kept for the refused-reviews notice
│   ├── audio/                 # Speech playback: the player, clip store, warmers, auto-play, media session, voices
│   ├── notebook/              # The Notebook's list view, search ranking, search box and JSON import
│   ├── learningLoop/          # Today's units as pure modules: eligibility, the planner, the active unit, day pin and unit
│   │                          #   starts on the device, stats and streak, and the theme map's sync
│   ├── appUpdate.ts           # New-version detection and the flush-then-reload flow
│   ├── libraryImages.ts       # Image marker helpers for lazy and offline images
│   ├── mergeDuplicates.ts     # Duplicate-card merging
│   ├── speech.ts              # Browser speech synthesis
│   └── logger.ts              # Console logging (silenced in production)
├── server/
│   ├── src/
│   │   ├── index.ts           # Process startup; hands signals and fatal errors to the shutdown
│   │   ├── shutdown.ts        # Graceful shutdown, whose forced exit (SHUTDOWN_DEADLINE_MS) beats Docker's SIGKILL
│   │   ├── app.ts             # Injectable Hono app, middleware, routes, static serving
│   │   ├── db.ts              # Re-exports db/: the SQLite schema + CRUD, split by table group (better-sqlite3)
│   │   ├── env.ts             # Environment variables (.env from project root)
│   │   ├── proxy-fetch.ts     # MUST use for ALL outbound HTTP (proxy-aware)
│   │   ├── middleware/        # auth.ts (requireAuth — session-cookie gate for /api/*), json-body.ts, rate-limit.ts
│   │   ├── shared/            # Import-free code the client, the server and the offline scripts all run
│   │   ├── ai/                # The AI routes' prompts, card generation and repair, and output sanitizers
│   │   ├── tts/               # The speech cache: synthesis, clips, the casual respelling and the backfill (offline voices
│   │   │                      #   like Natural's mimo-natural-v1 are imported, never synthesized)
│   │   ├── themes/            # Today's themes for own sentences: the classifier's input, prompt and boundary notes, the sweep
│   │   └── routes/
│   │       ├── auth.ts        # /api/auth/* — Google OAuth login + session
│   │       ├── items.ts       # GET /api/items, GET /api/items/:id, PUT /api/items
│   │       ├── item-images.ts # GET/PUT /api/items/:id/image, GET /api/items/images/manifest
│   │       ├── import.ts      # POST /api/import
│   │       ├── reviews.ts     # POST /api/reviews/apply, POST /api/reviews/:id/undo, GET /api/reviews/history and
│   │       │                  #   GET /api/reviews/set-days (per local day in the device's zone, the sentences Got it'd in
│   │       │                  #   Today's units, for the streak)
│   │       ├── themes.ts      # GET /api/themes: theme rows after a seq, and the sweep's progress
│   │       ├── study-events.ts # POST /api/study-events: the sentence lesson's study signals, a batch at a time
│   │       ├── learn-later.ts # GET/PUT /api/learn-later: the Learn later stars, outside item data
│   │       ├── sentence-enrichments.ts  # POST /api/sentence-enrichments/lookup and its images
│   │       ├── comparisons.ts # GET/PUT /api/comparisons
│   │       ├── essays.ts      # GET /api/essays/catalog
│   │       ├── tts.ts         # /api/tts/* — cached clips and timings, generation, the backfill
│   │       └── ai.ts          # /api/analyze, /api/compare, /api/extract-vocabulary, /api/transcribe
│   └── package.json
├── views/                     # Notebook, StudyEnhanced (Card review), SentencesView, RealLifeView, EssaysView, DetailView
│   ├── today/                 # The Today tab (own sentences): the plan, the themes browser, keys and Card review's host; a
│   │                          #   unit opens in the sentence lesson (views/detail)
│   ├── detail/                # The card view: SentenceReviewView, WordDetailView and their hooks
│   ├── notebook/              # The Notebook's parts
│   └── reading/               # The Real Life and Essays screens
├── components/                # UI components (incl. UserMenu — Google auth is active)
│   ├── search/                # The global search: queue, results sheet, notices
│   ├── review/                # The card review popup's parts
│   └── study/                 # The study session's parts
├── hooks/                     # App state and behavior, split out of App.tsx:
│   ├── useLibrary.ts          # The library in memory: latestItemsRef, updateItems(), pushNow(), pulls
│   ├── useLibrarySync.ts      # Device load/save, first sync, background pulls, debounced pushes, flush before sign-out/reload
│   ├── useLibraryActions.ts   # Save, delete, archive and reset handlers
│   ├── useReviewOutbox.ts     # Review outbox drain and refused reviews
│   ├── useUndoOffer.ts        # The undo pill for deletes, archives, unarchives, resets, refreshes, removing a word from
│   │                          #   a phrase and the search tray's Clear all
│   └── ...                    # Detail view, overlays, offline images, batch import, shortcuts, keyboard/gestures
├── scripts/offline/           # The Mac's enrichment cycle and the encrypted bridge to production (see Offline Data Bridge);
│                              #   scripts/offline/README.md indexes every script
├── ops/RESTORE.md             # Restoring production's database: the copies, what a restore loses, same-VPS and new-VPS restores
├── test/                      # Client, contract, offline-script and workflow tests (server tests: server/test/)
├── Dockerfile                 # Multi-stage, one digest-pinned node image: client build, server build (tsc), slim runtime
├── docker-compose.yml         # Single service, SQLite volume at ./data
├── .github/workflows/deploy.yml  # Auto-deploy on push to main
└── .env                       # DEEPINFRA_API_KEY, PORT (not committed)
```

## Data Model

Three item types stored as `StoredItem` wrappers in `types.ts`:
- **VocabCard** (`type: 'vocab'`) — single word with definition, IPA, examples, etymology, mnemonics
- **SearchResult** (`type: 'phrase'`) — phrase/sentence with multiple VocabCards in `vocabs[]`
- **SentenceData** (`type: 'sentence'`) — saved example sentence linked to a word. `preferredSpeechStyle` (`'natural' | 'clear' | 'casual'`, validated by `isPreferredSpeechStyle` in `server/src/validation.ts`) is the voice it was last heard or chosen in; showing the sentence switches to it, and unset follows the device's style

Type guards: `isVocabItem()`, `isPhraseItem()`, `isSentenceItem()`

### Speech styles
- Three styles (`TtsStyle`, `services/ttsSettings.ts`), Natural first and the default. `services/audio/voices.ts` maps each to the cache voice tokens it plays, best first, and the one the server generates: Natural `['mimo-natural-v1', 'Mia']` / `Mia`, Clear `['Mia']` / `Mia`, Casual `['casual']` / `casual` (a missing casual clip plays the Clear one while the server makes it).
- `mimo-natural-v1` is an offline voice (`OFFLINE_TTS_VOICES`, `server/src/tts/cache.ts`): the Mac generates, verifies and word-aligns its clips and imports them with `audio-import` (`OFFLINE_AUDIO_KIND=natural scripts/offline/dispatch-staged-offline-audio.sh`, releases `natural-audio-wave-*`). The server never synthesizes it, and `/api/tts/generate` skips it.
- The device's choice is stored in `tts_style_v2`. A device without it moves its old `tts_style` once: Casual stays, Clear or nothing becomes Natural.
- On the server, `migrateClearSpeechStyleToNatural` (`server/src/db/speech-style-migration.ts`) ran once at startup (`index.ts`): every live sentence with `preferredSpeechStyle: 'clear'` became `'natural'` through `writeItem`, so each took a new revision and devices pulled it by delta sync. The `speech_style_clear_to_natural_v1` row in `sync_meta` marks it done, in the same transaction, so it never runs again and Clear chosen later sticks. A rollback build older than Natural refuses items with `'natural'` (its validation allows only Clear and Casual).

## SQLite & Images

Images are stored as binary blobs in the server `image_blobs`/`item_images` tables and in a separate browser IndexedDB store. Item JSON carries only image markers.

- `GET /api/items` — always strips images for fast loading (~3MB response)
- `GET /api/items?images=true` — rejected; bulk image responses are disabled
- `GET /api/items/:id` — single item with images
- `GET /api/items/:id/image` — binary image endpoint used by lazy loading
- `POST /api/import` — bulk import endpoint (used for Firebase migration)

Study signals (`server/src/shared/study-events.ts`) live in `study_events`: one row per exposure of one of the learner's own sentences in the sentence lesson (time on screen while the page is visible and its window focused, engaged time with each idle gap capped at a minute and audio counted in full, analysis time under the same cap, plays, listens (those heard while away apart), lookups, word cards opened, Got its, how it was left, the schedule as it began, the Learn later star, the device kind and whether the app ran installed). On an iPhone or iPad the window's focus comes from its focus and blur events, since `document.hasFocus()` isn't reliable there; a desktop reads `document.hasFocus()`. Input counts only on the lesson, and time stops while a popup, the search results or a dialog covers it. They are the training data for a future model that ranks sentences by how well each is known; nothing in the app reads them yet. `views/detail/useStudySignals.ts` counts them without changing the screen, `services/studyEvents.ts` queues them (one localStorage key per exposure) and sends them as the lesson opens and closes, 20 seconds after an exposure ends, and with keepalive as the page hides. A copy queued as the page hides is replaced by the finished copy, never the other way round. Events from before focus and engaged time were counted carry no `version` (2 since): a model reads `engagedMs`, never raw `visibleMs`. The ★ Learn later star (L, or the star in the lesson's bottom row) lives outside item data, in `learn_later` (`server/src/shared/learn-later.ts`, `GET/PUT /api/learn-later`): each star or unstar carries the time it was made and the later one wins, so item sync's conflict rules never touch it. The client keeps the server's stars and its unsent changes in localStorage (`services/learnLater.ts`) and syncs as the lesson opens, after each toggle and on reconnect. Only runs opened from the Sentences tab and Today's units collect (`SentenceRunOptions.studySource`). `diagnose-production.yml` prints their counts, per device too.

Today's theme for each of the learner's own saved sentences lives in the `item_themes` table, outside item data. Its seq comes from `sync_meta.theme_seq` and moves only when a theme changes, so a device fetches `GET /api/themes?after=<its cursor>` and gets only the changes.

### IMPORTANT: Response size awareness
The full dataset with images is ~150MB. NEVER return all items with images in a single response — the browser will hang parsing it. That is why item JSON carries only image markers and `GET /api/items` refuses `images=true`.

## Sync Behavior

- On app load: `GET /api/items` (no images) → merge with local IndexedDB → display
- On save (5s debounce): bounded `PUT /api/items` batches push dirty items
- Visible clients pull paginated server-revision deltas every 8 seconds and on focus/reconnect/tab signals
- Reviews use a local outbox plus atomic `POST /api/reviews/apply`; retries are idempotent
- Deletions, archives, unarchives, SRS resets, Refresh with AI and removing a word from a phrase stay on the device while their 6-second undo pill is open (useLibrary's holdFromPush), then push at once
- A push that fails is retried on its own: after 8 seconds, then after longer waits up to 5 minutes, and at once when the connection returns (`services/syncRetry.ts`)
- Per-item dirty tracking via `lastSyncedHash` content hashing

## Offline Data Bridge

Enrichment runs on this Mac (`scripts/offline/`, LaunchAgent `com.dictprop.incremental-example-enrichment`, every six hours) and reaches production only through GitHub, since the Mac can't SSH to the VPS. The repository is public, so everything that crosses is encrypted by `scripts/offline/bridge-crypto.mjs`: AES-256-GCM under a key derived from the `SENTENCE_BRIDGE_KEY` secret, bound to the operation it was made for.

- **Exports** (production → Mac): `sentence-backfill.yml` leaves an encrypted artifact that expires within a day; the run's log shows only its size and hash.
  ```bash
  .tools/gh workflow run sentence-backfill.yml --repo younotafish/DictProp-VPS --ref main -f operation=corpus-export   # saved sentences: operation=export
  (umask 077 && GH_BIN=.tools/gh scripts/offline/fetch-workflow-export.sh <run-id> corpus-export <out.json>)       # saved sentences: sentence-export
  ```
  The fetch decrypts the artifact and checks the JSON, then deletes the artifact and the run's log. An export is plaintext production data: keep it out of the repository and delete it when done.
- **Imports** (Mac → production): the publisher uploads an encrypted release asset; the workflow decrypts it on the runner, for that operation and release tag only, and streams it to the VPS through `scripts/offline/vps-ssh.sh`, which trusts only the pinned host keys.
  - A publisher dispatches its import only while no deploy is queued or running (`scripts/offline/deploy-state.sh`), because a job queued in `dictprop-production` cancels the one waiting there.
  - It reruns a failed deploy at most once, while that deploy's commit is still main's head, and otherwise gives up with the reason.
- **Off-site backups** (production → Mac): the cycle's last step, `scripts/offline/offsite-backup.sh`, dispatches `offsite-backup.yml` when all of these hold:
  - the newest copy in `data/offsite-backups/` is 162 hours old;
  - production runs the cycle's commit;
  - no deploy, import, repair, recovery or backup is queued or running.

  It keeps the newest three. Each is a gzipped tar of the database copy from the VPS's backup slot, the live Caddyfile and a manifest, encrypted for `db-backup:<run id>`, verified without writing plaintext, and kept beside a `.json` sidecar. A failed attempt fails the cycle and holds the next one back for a day.

  The cycle makes no copy until the first one is made by hand; `ops/RESTORE.md` says how, and how to restore. Every copy needs the bridge key, so keep a copy of the key file off this Mac.
- `~/.config/dictprop/sentence_bridge_key` must match the `SENTENCE_BRIDGE_KEY` secret. To rotate: write a new key to the file (mode 0600), set the secret from the file, and fetch an export to check both.
- A cycle runs only the code at `vps/main`, the code GitHub deployed (`scripts/offline/vetted-checkout.sh`). A clean `main` behind it is fast-forwarded first, and when that changes the cycle's own code the cycle exits 75 so the next one runs the new code. Uncommitted changes to that code, local commits, another branch or a detached HEAD make it log why and exit 75. So does a root or `server/` `node_modules` that differs from its `package-lock.json` (`scripts/offline/check-installed-dependencies.mjs`): run `npm ci` in that folder, holding the cycle lock. A corpus export that ends without success is requested once more.
- Each cycle sweeps what the bridge leaves behind (`scripts/offline/sweep-bridge-leftovers.sh`): releases idle for six hours, past cycles' directories (publish-state/<stage>/<cycle>, and the stages' old fingerprint directories) and failed waves once idle for a week, the archives of published waves, the image loops' `streaming-quality/<cycle>` folders once a week idle, and the temp files a killed encryption or decryption leaves under `data/offline-backfill`, a decryption's held plaintext included, once a day old. No publisher waits longer than five hours (`cap_publish_deadline` in `deadline.sh`), so the sweep never takes a live release.
- Before a deploy, an export or a publish by hand, check that no cycle is running and hold its lock, `data/offline-backfill/incremental-example-enrichment/.cycle.lock` (`shlock`). Afterwards, `launchctl kickstart` the agent. Never `launchctl bootout` it: the sandbox can't bootstrap it again.

## Critical Patterns

### Stale Closure Prevention
`hooks/useLibrary.ts` owns `latestItemsRef`. Every library change goes through `updateItems()`/`replaceItem()`, which set the ref before returning, so the next handler, IndexedDB write or push sees the change. Always read `latestItemsRef.current` in event handlers and async work, not a closure-captured `savedItems`.

### Today's units
- Today is the Sentences tab's study grouped into units, with nothing added. A unit is a batch of one theme's own sentences that need review, never reviewed or due again (`needsReview`, `services/sentenceOrdering.ts`, as the Sentences tab counts them). Today takes own, live sentences with text (`isLoopEligible`, `services/learningLoop/standing.ts`), translated or not. Words and phrases are reviewed in Card review, which is classic Study as it was before Today, and Real Life and the Essays keep their own progress.
- Starting or continuing a unit opens the sentence lesson over its sentences through App's `handleViewSentence`, with `SentenceRunOptions { reviewSessionId: 'set:<unit id>', exitLabel: 'Today' }`. Its Got it records the classic Good (`'quick'`) on the one schedule the Sentences tab reads, in the unit's `set:` session, so a sentence Got it'd in either place is memorized in both.
- The planner (`services/learningLoop/planner.ts`) picks the theme (its score, the day pin, recent unit starts) and composes each unit (`setSize`; one sentence per word first, then round-robin top-ups; `spreadSiblings`), leaving an unfinished active unit's sentences out (`PlanInput.exclude`). The active unit is kept on the device (`today_unit_v1:<userId>`, `services/learningLoop/sessionStore.ts`) and offered as Continue while any of its live sentences needs review.
- The day's goal (`DAILY_SET_GOAL`: 12 distinct sentences) and the streak count only `'quick'` and `'triage'` sentence reviews in `set:` sessions: `services/learningLoop/stats.ts` for today, `GET /api/reviews/set-days` for the days before. A `'triage'` there is a choice made in the sets Today had before units (v3), so the days those met keep counting. Every other review passes no `set:` session id.
  - The set days are local calendar days in the device's IANA zone when the client sends `tz` (the reply names it as `timeZone`, spelled as sent); with `tzOffset` alone, from an older client, they are dates under that fixed offset. The client merges its recent history into them (`withRecentSetDays`, the larger count each day), bucketed the way the reply says the server bucketed, and uses a reply only while the device's day, offset and zone are those it was asked under (`setDaysKey`). Any rollback build must keep the set days' `task_type IN ('quick', 'triage')`.
  - The review history behind today's count reloads as Today shows (once it is a minute old) and every two minutes while the plan or All themes shows uncovered, so a unit finished on another device counts; a review the server refused leaves it. The plan's snapshot is taken again when the device's time zone changes, at the time it is then.
- Practice membership (`srs.practiceSince`, `sayableAt`, `practiceChangedAt`) is what v3's loop kept, and the client ignores it everywhere: a sentence's review state comes from its dates alone (`sentenceReviewState`). The server still accepts v3's task types `triage`, `speak` and `recall` with their allowed grades (`server/src/shared/review.ts`), since an older build's outbox may still send them, and `applyReviewEvent` applies their membership through `applyPracticeMembership` (`server/src/shared/practice.ts`), as the device's optimistic `updateAfterRating` does; undo restores it with the snapshot. Never set those fields anywhere else.
- The theme sweep (`server/src/themes/sweep.ts`) runs inside the server process with DeepSeek through the AI client:
  - it starts a minute after the server starts, half a minute after a save, an import, or a review whose seed brings a sentence the server never held, and when `GET /api/themes` finds work waiting; Today asks for themes every minute while sentences wait and every five minutes otherwise;
  - it sorts thirty of the learner's own sentences a request, the ones new to it first, one request at a time;
  - as it counts, it deletes theme rows of items that aren't sentences (the first build of Today sorted words too);
  - it pauses for 15 minutes on a spent balance, a refused key or three failed batches;
  - the shutdown stops it first.

  A sentence the model can't place three times stays Unsorted until its text changes, or the taxonomy does. The taxonomy (`server/src/shared/item-themes.ts`) is closed: changing its scenes means bumping `THEME_TAXONOMY_VERSION`. Then the sweep sorts every sentence again (about half an hour and a few cents for about 3,200 sentences), and each device fetches its theme rows afresh.

### Night mode
- The app is dark while the system is (`prefers-color-scheme`), with no switch of its own. Components keep their light classes (`bg-white`, `text-slate-900`, `bg-indigo-50`, `text-indigo-700`): `src/dark-theme.css` repaints the palette, and `scripts/generate-dark-theme.mjs` writes it from Tailwind's palette (run it after changing its rules or upgrading Tailwind; `test/client/dark-theme.test.ts` fails while the file is stale). Neutrals turn over, white surfaces go dark while `text-white` stays white, light shades become dark tints, and coloured text reads through Tailwind's `--text-color-*` namespace, so a coloured button's background keeps its colour.
- A literal colour class (`bg-[#f8f7f3]`) needs a `dark:` partner on the same line, and a dark pill or button whose text isn't white needs its own `dark:` text colour (NoticePill's dark tone). `index.html` has a theme-color for each scheme; the dark one is night mode's page colour.

### Sharing code between client and server
- Runtime code both sides run lives in `server/src/shared/` and imports nothing, so the client bundle, the server and plain-node offline scripts all load it (see its README for the import forms). The client reaches the rest of `server/src` only through `import type` / `export type`, which the bundler erases.
- A contract that needs a dependency (FSRS through ts-fsrs, the TTS key's hash) keeps two implementations and a behavioral parity test. A server module that an offline script imports has no relative imports, because plain Node can't map `./x.js` to `x.ts`. Node 22.18 or later loads those modules without a flag, so both package.json files require `>=22.18 <23`, and `test/offline/offline-server-imports.test.ts` checks each one: node: imports only, and it loads under plain node.
- `test/contracts/shared-contracts.test.ts` checks the folder's modules, the client's imports and the Dockerfile's copy of the folder ahead of the client build.

### Storage Keys (per-origin)
- IndexedDB: `PopDictDB` v4 → `items_v2` per-item records. `item_updates` (a journal) and the full-library snapshot in `meta` are what older builds wrote: launch folds whatever they still hold into the records once and empties them (`services/libraryStore.ts`)
- localStorage holds only small state (the `review_mutations_pending_*` outbox, settings); never mirror the library there — it doesn't fit, and stripped copies once overwrote full items on the server
- **Each domain/origin has separate browser storage** — data on `localhost:3000` is separate from `dictprop.online` and `107.152.47.101:3000`

### Docker Build Pitfalls
- Rollup needs platform-specific binaries — do NOT use `--ignore-scripts` with the client's npm ci (only the server-build stage, which just runs tsc, skips install scripts)
- Compose never builds: deploys set `DICTPROP_IMAGE` to the release image. For a local image, `docker build -t dictprop-vps:local .`
- VPS has 2GB RAM, but local Docker builds can still OOM. Keep swap available: `fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile`

### Caddy (HTTPS)
- Caddyfile at `/etc/caddy/Caddyfile` on VPS
- Auto-provisions Let's Encrypt certificates
- If cert fails, clear stale state: `caddy stop && rm -rf /var/lib/caddy/.local/share/certmagic && systemctl start caddy`
- Caddyfile must NOT have leading whitespace in domain names (heredoc indentation can cause `eof` identifier errors)
- `www.dictprop.online` reaches the app, which redirects it to the apex with a 308 (`server/src/canonical-host.ts`), so sign-in cookies live on one origin

## Environment

- `.env` file at project root (not committed):
  - `DEEPINFRA_API_KEY` — required for immediate AI analysis, speech, and transcription (the VPS never generates images or detailed explanations)
  - `PORT` — server port (default: 3001 local, 3000 in Docker)
  - `DATA_DIR` — SQLite database directory (default: ./data)
  - `PUBLIC_ORIGIN` — optional canonical OAuth origin (production safely defaults to `https://dictprop.online`)
  - `OWNER_GOOGLE_EMAIL` — owner allowlist for bootstrapping a fresh database; existing deployments also require the first admin account
- VPS `.env` is at `/opt/dictprop-vps/.env` (not managed by git)
- GitHub Actions secret `VPS_SSH_KEY` — VPS SSH private key for automated deploys
