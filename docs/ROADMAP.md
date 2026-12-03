# NuzTracker — Development Roadmap

**Date:** 2026-12-03
**Status:** pre-1.0, zero commits, runs on the author's machine
**License:** AGPL-3.0-or-later (inherited via absorbed Lockstep data and code)

---

## 1. Executive summary

NuzTracker is roughly **85% of a feature set and 40% of a product**.

The hard part is done and done well. Save parsing through PKHeX covers Gen 3–9. Live RAM tracking works for Gen 3/4 over mGBA, BizHawk and DeSmuME. The data layer carries 49 game packs, Gen 1–9 species/move/ability/item tables, learnsets, TM compatibility, catch rates and fusion rules. The analysis layer has a damage calculator, boss matchup scoring, coverage matrix, Showdown export and run statistics. The UI has 27 components including journey, stats, overlay, fusion, TM compat and i18n.

What is missing is not another feature. It is the scaffolding that turns a working codebase into something that can be trusted, installed, and handed to another person:

1. **No history.** `master` has zero commits. Nothing is tracked. There is no baseline to diff, revert, bisect or review.
2. **No distribution path.** The API binds `localhost:5178` and does not serve `frontend/dist`. There is no build artifact, installer, or documented way to run this on a second machine.
3. **The rules engine is advisory, not authoritative.** Dupes, shiny clause, level caps, and wipe are all *suggestions* the player resolves by hand, and level caps silently do nothing for 40 of the 49 packs.

Everything below is ordered around closing those three gaps before adding surface area.

---

## 2. Objective

**North star:** the run recorder you leave open while playing — it watches the game, tells you the truth about your run, and never asks you to type in a Pokémon.

**Positioning against the field:**

| Tool | Data source | Weakness we exploit |
|---|---|---|
| Lockstep | Emulator RAM | Setup-heavy, emulator-specific, no offline save-diff history |
| Nuzlify | Save upload | Cloud SaaS, no privacy, Gen 1–6 only |
| nuzlocke.app | Manual | Abandoned, data lost |
| Spreadsheets | Manual | No validation, no analysis |

**What makes NuzTracker different:** it reads the save file *and* the running emulator, keeps a durable timeline of what happened, and runs entirely on your machine. It is the only one of these that can reconstruct **the past** of a run, not just display the present.

**Who it is for:** the author first, then the small subset of Nuzlocke players who already run emulators, care about data accuracy, and would rather self-host than upload their save to a website.

**What success looks like at v1.0:**
- A person can clone the repo, run one command, and be tracking a run in under five minutes.
- Every supported pack has working level caps, encounters and bosses.
- The rules the user enables are actually evaluated by the server.
- A finished run produces a timeline and post-mortem worth sharing.

---

## 3. Where we are today

### 3.1 Capability matrix

| Subsystem | State | Confidence |
|---|---|---|
| Save parsing (Gen 3–9) | Complete, PKHeX-backed, tested | High |
| Live RAM sync (Gen 3/4) | Working, 3 emulator bridges, untested at service level | Medium |
| Save-file watching | Working, event-driven, coexists with sync | Medium |
| Game data (49 packs) | Complete data, incomplete wiring | High |
| Encounters / route attribution | Working, heuristic-based | Medium |
| Rules engine | Partially enforced, partially advisory, partly dead config | Low |
| Analysis (damage, matchup, coverage) | Working, shallow assumptions | Medium |
| Run history / timeline | Working, capped at 100 events | Medium |
| Stats / post-mortem | Working, minimal | Medium |
| Overlay / streaming | Working | Medium |
| PWA / offline | Service worker only, no offline app | Low |
| Distribution | None | — |
| Persistence | SQLite JSON blob, no migrations | Medium |
| Security | None (localhost assumption) | Low if exposed |
| Tests | 41 backend, 21 frontend; hot paths untested | Medium |
| Git history | Zero commits | — |

### 3.2 What is genuinely strong

- **The data moat.** 49 packs including romhacks (Radical Red, Unbound, Inclement Emerald, Renegade Platinum, Emerald Kaizo, Infinite Fusion, Blaze Black, Run & Bun). This took the most work and is the hardest thing to replicate.
- **Two independent data paths.** Save-file watching works without any emulator integration; RAM sync works without saving. They degrade into each other in principle, even if the fallback isn't wired yet.
- **The diff engine.** It already models deaths, evolutions, dupes, level-cap breaches, wipes, badges and timeline entries as events. That's the foundation of a real recorder; it just needs a durable store and a policy.
- **Breadth of analysis.** Damage calc, matchup readiness, coverage, TM compat, evolution items, stats. Most competitors have one or two of these.

### 3.3 What is thin

- **Level caps for 40 of 49 packs.** Caps come from `data/games/*.json` (9 packs). The other 40 have `data/lockstep/games/<pack>/levelcaps.json` sitting unused, and `gameData.GetNextLevelCap` returns `null`, so the warning silently never fires. This is a correctness bug, not a missing feature.
- **Rules that don't run.** `Ruleset.Mode` has no backend behavior. `TeamCapDistance` and `FuseEverything` are dead fields. `BlindFlight*` is frontend-only. Species clause exists only as a side effect of evolution-line dupe detection.
- **Sync failure handling.** `scriptOffline`, `teamNotFound`, `unknownGame` and `wrongGame` all end at a status string. There is no retry UI and no fallback to the save watcher the user already configured.
- **Two writers, one row.** `SaveWatcher` and `EmulatorSyncService` both write the same `Run`; last writer wins, and only `BossNotes` is preserved in `RunStore.Save`.
- **Heuristics presented as facts.** Route attribution matches place-name substrings with `Take(20)` candidates; Gen 4 battle scanning probes around a hardcoded address; opponent matching is PID-based. When these are wrong they are wrong silently.

---

## 4. Structural risks

| ID | Risk | Consequence | Mitigation |
|---|---|---|---|
| R1 | Zero commits | No rollback, no bisect, no review, one bad edit from unrecoverable | Initial commit + branch discipline (Phase 0) |
| R2 | No distribution | The project can only ever run on this machine | Serve SPA from Kestrel, publish artifact, document (Phase 3) |
| R3 | Advisory rules | "Nuzlocke tracker" that doesn't track the rules | Server-side evaluation with explicit override (Phase 2) |
| R4 | Cap data divergence | Level caps silently off for 40 packs; players trust a number that isn't enforced | Unify on Lockstep `levelcaps.json` (Phase 1) |
| R5 | Dual writers | Sync and watcher overwrite each other; a save poll can resurrect a dead Pokémon | Single write path + conflict policy (Phase 1) |
| R6 | Untested hot paths | Poll loop, SSE, watcher debounce, sprite cache, overlay all untested | Targeted tests (spread across phases) |
| R7 | No auth, open CORS | Fine on localhost, unsafe the moment it reaches the LAN | Token + bind policy before LAN mode (Phase 3) |
| R8 | AGPL obligations | Network use counts as distribution; any hosted instance must offer source | Already accepted via LICENSE; do not add closed components |

**R4 deserves emphasis.** A Nuzlocke tracker that reports "no cap" for Radical Red because its cap file lives in a different folder is worse than one that admits it doesn't know. Silent wrong answers erode the only thing this app sells: accuracy.

---

## 5. Roadmap

Effort in focused working days. Phases are sequential; tasks within a phase are ordered but mostly independent.

### Phase 0 — Foundations (2 days)

*Outcome: the project becomes a project.*

| # | Task | Done when | Est. |
|---|---|---|---|
| 0.1 | Initial commit of the full tree | `git log` shows a baseline; `nuztracker.db`, `dist`, `bin`, `obj` untracked | 0.5d |
| 0.2 | `README.md`: what it is, prerequisites, `npm run dev`, data folder layout, license note | A stranger can get to a running app from the README alone | 0.5d |
| 0.3 | CI: `dotnet test`, `vitest`, `typecheck`, `lint` on push | Green check on a PR that breaks nothing; red on one that does | 0.5d |
| 0.4 | Delete or implement dead config (`TeamCapDistance`, `FuseEverything`, `Ruleset.Mode`, stale Settings checkboxes) | No field in `Ruleset` is unread by both server and client | 0.5d |

### Phase 1 — Trustworthy run record (11 days)

*Outcome: the app's answers are correct, and it doesn't lie when it doesn't know.*

| # | Task | Why | Done when | Est. |
|---|---|---|---|---|
| 1.1 | Unify level caps on `data/lockstep/games/<pack>/levelcaps.json` for all 49 packs; keep `data/games` bosses as an override | Fixes R4; 40 packs currently report no cap | A test asserts every loaded pack yields a non-null next cap at badge 0 | 2d |
| 1.2 | Single write path: sync wins while `Connected`, watcher is authoritative otherwise; serialize both through one mutator | Fixes R5; prevents a save poll resurrecting a dead mon | A concurrent-write test proves no lost death/badge/notes | 2d |
| 1.3 | Auto-fallback: after N failed sync ticks with a watched path configured, surface "switching to save watching" and do it | The two data paths should degrade into each other | Killing the Lua bridge mid-run keeps the UI updating | 1d |
| 1.4 | Route attribution from `MetLocation` IDs, not place-name substrings; attach a confidence score; allow manual override | Turns the encounter list from a guess into a record | A Gen 3 and Gen 4 fixture each attribute to the exact route | 2d |
| 1.5 | Durable timeline: append-only table with retention, replacing the 100-event array | History is the differentiator; 100 events is one bad afternoon | A long run renders >100 events past the old cap | 2d |
| 1.6 | Fingerprint hardening: drop `ID32`, resolve EC/PID collisions instead of throwing | Today a collision is an unhandled 500 | Duplicate-fingerprint fixture no longer throws (test exists; stop catching it) | 1d |
| 1.7 | Sync diagnostics panel: last tick, last error, bytes read, profile detected, retry now | "unreachable" is not a diagnosis | Each failure state has a user-actionable message | 1d |

### Phase 2 — Rules engine (9 days)

*Outcome: the rules the user turns on are the rules the app enforces.*

| # | Task | Why | Done when | Est. |
|---|---|---|---|---|
| 2.1 | Define a `RuleEvaluation` result type: `pass / warn / block` + reason + subject | Today every rule invents its own event shape | One type covers dupes, caps, first-encounter, shiny, wipe | 1d |
| 2.2 | Dupes / species clause at *encounter* time, not catch time | Advisory-after-the-fact is useless; the decision happens when the mon appears | A new wild encounter is flagged before it is caught | 2d |
| 2.3 | First-encounter-per-route lock with explicit override reasons | The core Nuzlocke rule nobody implements properly | Catching a second mon on a route is blocked unless overridden | 2d |
| 2.4 | Shiny clause as a real exemption flow (catch allowed, dupe ignored, logged) | Currently cosmetic | A shiny on a duped line is accepted and logged | 1d |
| 2.5 | Wipe → `Outcome = Lost` → run lock, with revive escape hatch | Half-built today | Losing the last mon ends the run, visibly | 1d |
| 2.6 | Wire `RulesView` to real state; version rule presets | UI currently edits fields the server ignores | Every checkbox changes observable behavior | 2d |

### Phase 3 — Ship it (10 days)

*Outcome: someone other than the author can install and use it.*

| # | Task | Why | Done when | Est. |
|---|---|---|---|---|
| 3.1 | Serve `frontend/dist` from Kestrel with SPA fallback + `/overlay/` route | Removes the two-process requirement and makes the PWA real | One process serves API, SPA and overlay | 1d |
| 3.2 | Publish profile: self-contained binary + `data/` folder + first-run DB creation | "Clone and run" is not an install story | A zip runs on a clean Windows machine | 2d |
| 3.3 | Docker compose as the alternative path | The self-hosted audience expects it | `docker compose up` produces a working instance | 1d |
| 3.4 | LAN mode: configurable bind, opt-in token auth, rate limits on overlay/pair keys | R7; also unlocks the phone-as-second-screen use case | Phone on the LAN reads a run with a token | 2d |
| 3.5 | Offline PWA: cache app shell + last run snapshot, queue nothing, show stale badge | "Offline" currently means "sprites cached" | Airplane mode still shows the last run | 2d |
| 3.6 | Persistence migrations: `schema_version`, JSON upgrader, WAL, indexed overlay/pair lookups | Every future schema change is currently a data-loss event | A v1 DB opens under v2 code | 2d |

### Phase 4 — Depth and analysis (14 days)

*Outcome: the analysis layer stops being a calculator and starts being advice.*

| # | Task | Why | Done when | Est. |
|---|---|---|---|---|
| 4.1 | Damage calc: real stats incl. items/abilities/weather/screens; per-pack boss EV/IV | Current model assumes boss IV 24 / EV 0 | A known OHKO from a guide reproduces exactly | 3d |
| 4.2 | Boss prep: rank the boss's threats against *your* team, suggest pivots and sacrifices | Matchup readiness % is a score, not a plan | Each boss shows its three scariest mons and your best answer | 3d |
| 4.3 | Post-mortem: death clustering by route/boss/cause, "what ended this run" | The timeline exists; the insight doesn't | A finished run produces a shareable summary | 2d |
| 4.4 | Coverage gap finder: "you have no answer to Ground; Route 12 offers X" | Type coverage is displayed but not acted on | The matrix names a concrete catch target | 2d |
| 4.5 | Randomizer detection: read actual species from the save, rebuild the encounter table from reality | Widest open gap in the whole space; a spike first | A randomized Emerald save yields correct routes | 4d |

### Phase 5 — Ecosystem (post-1.0)

Only after Phase 3 ships.

- Gen 5–7 RAM sync (Gen 5 is the largest Nuzlocke audience; budget 8d+ and treat as its own project).
- Custom pack editor UI (3d) — the data is already structured; only authoring is missing.
- Importers from nuzlocke.app exports and Lockstep runs (2d) — a migration path for abandoned-tool refugees.
- i18n completion and community translation workflow (2d).
- Switch/3DS live sync: only if a target emulator exposes a stable memory API. Until then, file watching is the honest answer.

---

## 6. Backlog (not scheduled)

| Item | Impact | Effort | Note |
|---|---|---|---|
| Overlay theming / layout presets | Med | 2d | Streamer-facing; Phase 5 at earliest |
| CSV / PDF export | Low | 1d | JSON covers the need |
| Compare view backend | Low | 1d | Works client-side today |
| Encounter table coverage for all gens | Med | 3d | `EncounterTableService` is reflection-based and brittle |
| Sprite cache TTL + fallback | Low | 1d | Works offline today |
| Auth for personal multi-user | Low | 3d | Only if LAN mode gets real use |
| Mobile-native app | Low | — | PWA is the answer |
| SoulLink / multiplayer | None | — | Explicit non-goal |

---

## 7. Non-goals

- **Multiplayer, SoulLink, co-op.** Different data model, different product, already owned by Lockstep.
- **A hosted service.** AGPL plus save-file privacy makes local-first the whole point.
- **Competing on emulator breadth.** Three bridges is enough; file watching covers the rest.
- **Manual-entry parity.** If a feature requires typing in a Pokémon, it is out of scope.
- **Perfect legality enforcement.** Flagging is enough; policing is not the job.

---

## 8. Release gates

**v0.1 — "It's a repo"** (end of Phase 0)
Commit exists, CI green, README lets a stranger run it.

**v0.5 — "It's correct"** (end of Phase 2)
Caps work for all 49 packs. Rules enforce. One writer. Long runs don't lose history.

**v1.0 — "It's software"** (end of Phase 3)
Single-process install, Docker path, PWA offline, migrations, LAN with auth. A stranger can run a full Nuzlocke start to finish without touching a terminal after install.

**v1.5 — "It's smart"** (end of Phase 4)
Damage calc trustworthy, boss prep actionable, post-mortem worth sharing, randomizer supported.

---

## 9. Open decisions

1. **Personal tool or public release?** This changes Phase 3 substantially. Public means installers, docs, issue templates, and AGPL compliance surface. Personal means "run it from the repo" is acceptable and Phase 3 collapses to task 3.1.
2. **LAN or strictly localhost?** LAN unlocks the phone second-screen but drags in auth, TLS questions, and a threat model that does not exist today.
3. **Enforcing or advisory rules?** Phase 2 assumes enforcing with explicit overrides. If you prefer the app to never block, 2.2–2.4 become warnings and the phase halves.
4. **Is randomizer support worth 4+ days?** It is the biggest differentiator on the board and the biggest unknown.
5. **Next generation for RAM sync?** Gen 5 has the largest Nuzlocke population; Gen 6/7 are more complex. Pick one, not both.

---

## 10. How progress is measured

| Metric | Today | Target |
|---|---|---|
| Commits on `master` | 0 | ≥1 per task |
| Packs with working level caps | 9 / 49 | 49 / 49 |
| Rules evaluated server-side | 3 of 9 | 9 of 9 |
| Untested hot paths | 7 | ≤2 |
| Processes to run the app | 2 (API + Vite) | 1 |
| Time from clone to tracking | undocumented | < 5 min |
| Writers per run | 2 | 1 |
| Install paths | 0 | 2 (binary, Docker) |

---

## Appendix — What "done" looked like for the last milestone

For calibration: the Lockstep absorption added 49 packs, RAM sync for Gen 3/4, Lua bridges, overlay, fusion, TM compat, catch rates, stats, journey and i18n — and finished at **41 backend / 21 frontend tests passing**. That is a large, real feature gain. The roadmap above deliberately spends the next comparable effort on correctness and shippability instead of more surface area, because surface area is no longer the constraint.
