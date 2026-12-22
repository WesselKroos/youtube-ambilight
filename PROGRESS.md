# PROGRESS — Safari Canvas 2D Filter Compatibility

Living log for `SPEC.md` / `PLAN.md`. Updated by the orchestrator after each phase.

- **Branch:** `safari`
- **Baseline commit:** `861d1cb`
- **Environment:** macOS (arm64), Safari 27.3.1, Xcode 27 beta toolchain, Node `v24.14.0` (repo `.nvmrc`/engines pin `22.23.5`; unchanged), npm `11.9.0`
- **Status legend:** `todo` · `in-progress` · `blocked` · `done` · `pending-manual`

## Phase Status

| Phase | Owner | Status | Files | Notes |
| --- | --- | --- | --- | --- |
| 0 | Orchestrator | done | `SPEC.md`, `PLAN.md`, `PROGRESS.md` | Docs created; baseline recorded below |
| 1 | Subagent `filter-core` | done | `canvas-filter-core.js`, `canvas-filter.js`, `tests/canvas-filters/core.test.js`, `package.json` | 23/23 tests pass; ESLint clean; API frozen |
| 2a | Subagent `webgl-integration` | done | `projector-webgl.js` | `CompositedCanvasFilter` integrated; no `supportsCanvasFilter`; ESLint clean, build passed |
| 2b | Subagent `shadow-integration` | done | `projector-shadow.js` | `OffscreenBlurFilter` wraps disabled-direction cut-outs; no inline/permanent filter; ESLint clean, build passed |
| 2c | Subagent `test-harness` | done | `tests/canvas-filters/harness.html`, `harness.js` | 10 checks; Safari 27.3.1 manual run reported `PASS 10/10`; zero 404s |
| 3 | Subagent `verifier` | done | — | Read-only verdict: CHANGES REQUIRED — 1 Critical (native `CompositedCanvasFilter` cache skipped `ctx.filter` re-apply after canvas resize), 0 Major, 3 Minor, 2 Nit; all builds/tests/hashes passed |
| 4 | Fixer + orchestrator | done | `canvas-filter.js`, harness, `browser-layer.test.js`, docs | Critical + Nits fixed; 24/24 tests; harness `PASS 11/11`; re-verifier verdict PASS; docs finalized |

## Baseline Evidence (Phase 0, before code changes)

| Check | Result |
| --- | --- |
| `git status` | Clean on `safari` at `861d1cb` |
| `npm run build:web` | Passed; pre-existing Rollup warning about `live-chat.js` IIFE `output.name` only |
| `npm run build:safari:app` | Passed (`** BUILD SUCCEEDED **`) |
| `npx eslint src/scripts/libs/projector-webgl.js src/scripts/libs/projector-shadow.js` | Exit 0, no warnings/errors |
| Baseline `dist/manifest.json` SHA-256 | `a49026883c033fa85a44a94f737591537dcf6106b25859cf03a41d069d69c23b` |
| Baseline `dist/styles/content.css` SHA-256 | `387f97a9ad55ddaf135bb15e98e37b50cf9b6d11bddcdbd88b75eefd5c08e8d4` (CSS expected unchanged) |
| Baseline `dist/scripts/content-isolated.js` SHA-256 | `8623a1488881fc7666319757a95a6bfbd8a9c296872530964e23c86abd38cd5a` (will change) |

## Change Log

- **2026-12-22 — Phase 0:** Captured baseline build/lint/SHA evidence; wrote `SPEC.md`, `PLAN.md`, `PROGRESS.md`.
- **2026-12-22 — Phase 1 (`filter-core`):** Added `canvas-filter-core.js`, `canvas-filter.js`, `tests/canvas-filters/core.test.js`; `package.json` gained only `scripts.test` (`node --test tests/canvas-filters/*.test.js`, because Node 24 rejects a directory argument). `npm test` 23/23 pass; ESLint clean on new files. Browser module uses explicit `.js` import specifier so the static harness can load it directly.
- **2026-12-22 — Phase 2a (`webgl-integration`):** `ProjectorWebGL` now creates `CompositedCanvasFilter` in `initBlurCtx()` (recreated on context restore) and calls `setBlur()` in `rescale()`; ad-hoc `supportsCanvasFilter`/inline CSS block removed.
- **2026-12-22 — Phase 2b (`shadow-integration`):** `ProjectorShadow` uses `OffscreenBlurFilter.drawWithBlur(1.5, ...)` around all disabled-direction cut-outs; geometry, cache key and gradient drawing unchanged.
- **2026-12-22 — Phase 2c (`test-harness`):** Added self-checking browser harness with 10 rows. Subagent executed it in Safari 27.3.1 via local static server: `PASS 10/10`, all module requests 200, no 404s.
- **2026-12-22 — Phase 3 (`verifier`, read-only):** Re-ran gates: `npm test` 23/23; target ESLint clean; `build:web` pass (only pre-existing warning); `build:safari:app` pass; manifest/CSS hashes match baseline; dist contains new filter modules. Found Critical: native `CompositedCanvasFilter` early-return cache skipped `ctx.filter` after `blurCanvas` resize (Chrome/Firefox would lose blur); Nit: scratch context state not isolated; Minor: harness probe circularity + missing native resize check, tests outside ESLint, manual QA rows pending. Safari harness was not re-run by verifier because `safaridriver` remote automation requires interactive enabling.
- **2026-12-22 — Phase 4 (`fixer`):** Fixed Critical: `CompositedCanvasFilter._setNativeBlur()` now always re-applies `ctx.filter` while still caching inline style clearing; added `save()`/`finally restore()` around fallback scratch callback. Strengthened harness with independent native probe and native/fallback resize check (now 11 rows), removed unnecessary `async`; added `tests/canvas-filters/browser-layer.test.js` native resize regression test. `npm test` 24/24; Safari harness `PASS 11/11`; re-verifier verdict PASS (no Critical/Major findings).

## Automated Gate Results (latest run, after Phase 4)

| Command | Status | Evidence |
| --- | --- | --- |
| `npm test` | pass | 24/24 pass, 0 fail (~45 ms): 23 core + 1 browser-layer native resize regression test |
| `npm run build:web` | pass | Sass, Rollup + ESLint, Safari manifest, HTML/images succeeded; only pre-existing `live-chat.js` IIFE `output.name` warning |
| `npm run build:safari:app` | pass | `** BUILD SUCCEEDED **`; built extension script matches `dist` |
| Target ESLint | pass | `npx eslint canvas-filter-core.js canvas-filter.js projector-webgl.js projector-shadow.js` exit 0, no warnings/errors; harness/new tests also checked with `require-await`/`no-unused-vars` rules — clean |
| Dist bundle check | pass | `content-isolated.js` contains `CompositedCanvasFilter`, `OffscreenBlurFilter`, `gaussianBlurAlpha`; no `supportsCanvasFilter` |
| `dist/manifest.json` SHA-256 unchanged | pass | `a49026883c033fa85a44a94f737591537dcf6106b25859cf03a41d069d69c23b` (matches baseline) |
| `dist/styles/content.css` SHA-256 unchanged | pass | `387f97a9ad55ddaf135bb15e98e37b50cf9b6d11bddcdbd88b75eefd5c08e8d4` (matches baseline) |
| `dist/scripts/content-isolated.js` SHA-256 | info | `2c39e15472ba71b2357a6c9057706ddb26dfa2503bf80e63296b088b20b47cd0` (changed from baseline `8623a148…`, expected) |
| Safari harness | pass | `PASS 11/11` in Safari 27.3.1 via local static server + AppleScript; all module requests 200, no 404s; screenshot confirmed row 1 (probe false) and row 5 fallback resize. `safaridriver` remote automation is not enabled and requires interactive authorization, so harness is manual/AppleScript gate. |
| Re-verification | pass | Independent read-only re-check after Phase 4: prior Critical resolved, new test/harness meaningful, no new Critical/Major findings |

## Manual Safari / YouTube QA

Status: **pending-manual** — the implementation must be installed in Safari and observed on YouTube. This agent environment has no interactive YouTube session/visual verification capability, and `safaridriver` remote automation is disabled (requires user authorization in Safari Settings). Automated build, unit tests, Safari harness (11/11) and code review all pass; the rows below remain for a human to execute with the built extension using `PLAN.md §3.3`.

| # | Scenario | Status | Notes |
| --- | --- | --- | --- |
| 1 | WebGL blur values 0–100 live | pending-manual | Requires installed extension + YouTube playback and visual comparison to baseline `861d1cb` |
| 2 | Colour + HDR filters | pending-manual | Not touched by this change; still requires manual visual confirmation |
| 3 | 2D fallback (WebGL off) | pending-manual | Requires switching WebGL renderer in extension options and reload |
| 4 | Direction toggles, WebGL + 2D | pending-manual | New blurred cut-out edges need visual confirmation |
| 5 | Light/dark theme with disabled direction | pending-manual | Harness verifies computed `invert(1)` with no inline filter; full extension theme requires manual check |
| 6 | View modes, resize, scroll, fixed position | pending-manual | Resize fallback/ native path covered by tests; visual alignment needs manual check |
| 7 | Lifecycle (reload, switch video, pause/play, tab hide/show, fullscreen) | pending-manual | Context-restore code reviewed; live YouTube lifecycle requires manual check |
| 8 | Performance (Frametimes/Framerates, toggle cost) | pending-manual | Node Gaussian 512×512 sigma 1.5 ≈ 5–7 ms; harness timing passes; live frame stats need manual check |
| 9 | Options/import-export/embed smoke | pending-manual | Options/storage/manifest untouched (manifest byte-identical); smoke check remains manual |

## Risks / Open Issues

- No known code defects; Phase 4 critical fix independently re-verified.
- Manual Safari/YouTube QA matrix remains pending (see reasons above); must be completed before considering user-facing rollout done.
- Low-risk notes from verifier left intentionally unchanged: `tests/**` is outside the default `eslint.config.js` coverage (new test/harness were checked manually with matching rules); `gaussianBlurAlpha` does not clamp extreme finite sigma values, but current callers pass constant `1.5`; module-level native probe cache is per-process (isolated per test file under `node --test`).
- Working tree changes are uncommitted on `safari` (no commit requested). `dist/` and `Xcode/build/` remain ignored.

## Next Step

- Human QA: run `npm run build:safari:app` (or `npm run build:safari`) and execute `PLAN.md §3.3` manual matrix in Safari/YouTube; update rows above. Optionally commit the reviewed changes when ready.
