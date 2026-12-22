# PLAN — Safari Canvas 2D Filter Compatibility

This plan executes `SPEC.md`. All coding is delegated to subagents with disjoint file ownership. The orchestrator owns documentation, coordination, final integration and reporting.

## 1. Ground Rules

- Work in `/Users/andriy/Staff/ambientLight/youtube-ambilight` on branch `safari`; do not switch branches or commit without an explicit request.
- Scope is Safari/WebKit. Do not add user-facing settings, dependencies, manifest changes or storage migrations.
- One writer per file at a time. Subagents must not edit `SPEC.md`, `PLAN.md` or `PROGRESS.md`; they report results to the orchestrator, who updates `PROGRESS.md`.
- API of the new modules is frozen after Phase 1. Parallel integration tasks rely on the signatures in `SPEC.md §4`.
- If a task reveals a design problem, stop and report it instead of silently expanding scope.
- Coding gates are run by the responsible subagent and re-run by the verifier independently.
- Manual visual checks in real Safari are performed outside the automated harness; anything not actually observed stays `pending` in `PROGRESS.md`.

## 2. Phases and Subagent Ownership

| Phase | Subagent | Owns (write) | Depends on | Deliverable / exit criterion |
| --- | --- | --- | --- | --- |
| 0 | Orchestrator | `SPEC.md`, `PLAN.md`, `PROGRESS.md` | — | Baseline build/tests recorded; docs created. **Done.** |
| 1 | `filter-core` | `src/scripts/libs/canvas-filter-core.js`, `src/scripts/libs/canvas-filter.js`, `tests/canvas-filters/core.test.js`, `package.json` (`scripts.test` only) | Phase 0 | Modules implement `SPEC.md §4.1–4.2`; `npm test` passes; ESLint clean on new src files. |
| 2a | `webgl-integration` | `src/scripts/libs/projector-webgl.js` only | Phase 1 | `CompositedCanvasFilter` replaces ad-hoc fallback; no `supportsCanvasFilter` remains; target ESLint clean. |
| 2b | `shadow-integration` | `src/scripts/libs/projector-shadow.js` only | Phase 1 | `OffscreenBlurFilter` wraps direction cut-outs; no permanent filter/inline style; target ESLint clean. |
| 2c | `test-harness` | `tests/canvas-filters/harness.html`, `tests/canvas-filters/harness.js` only | Phase 1 API; final run after 2a/2b | Self-checking Safari harness covering `SPEC.md §6`; no production edits. |
| 3 | `verifier` (read-only) | — | Phases 1, 2a, 2b, 2c | Independent review + test/build/lint run; defect report with file/line evidence. |
| 4 | `fixer` (conditional) + orchestrator | Files named in verifier findings | Phase 3 | Fixes applied, gates re-run, docs finalized. |

Phases 2a, 2b and 2c may run in parallel after Phase 1 is accepted because they own disjoint files.

## 3. Verification Gates

### 3.1 Automated (must pass)

Run from the repository root:

```bash
npm test
npm run build:web
npm run build:safari:app
npx eslint src/scripts/libs/canvas-filter-core.js src/scripts/libs/canvas-filter.js src/scripts/libs/projector-webgl.js src/scripts/libs/projector-shadow.js
shasum -a 256 dist/manifest.json
```

Expected:

- `npm test`: all Node tests pass (`node:test`, no new dependencies).
- `npm run build:web`: succeeds; Sass, Rollup + ESLint, Safari manifest, HTML/images. The pre-existing Rollup `live-chat.js` output-name warning is allowed; no new warnings.
- `npm run build:safari:app`: `** BUILD SUCCEEDED **`.
- Target ESLint: exit 0, no warnings/errors.
- `dist/manifest.json` SHA-256 stays `a49026883c033fa85a44a94f737591537dcf6106b25859cf03a41d069d69c23b` (byte-identical to baseline).
- `git status` shows only intended source/test/doc changes; `dist/` and `Xcode/build/` remain ignored.

### 3.2 Safari browser harness

```bash
python3 -m http.server 8000
# open http://localhost:8000/tests/canvas-filters/harness.html in Safari
```

Checklist inside the harness:

1. Environment shows User-Agent and detected native canvas-filter support.
2. Native probe result matches actual rendering capability (Safari 27 currently reports `false`).
3. `CompositedCanvasFilter` forced fallback: CSS `filter`/`webkitFilter` set with correctly converted px; tiny non-zero blur floor works; zero blur clears both properties; no redundant writes on repeat.
4. `CompositedCanvasFilter` auto mode: native path clears inline CSS and sets `ctx.filter`; fallback path sets only CSS; zero clears.
5. `OffscreenBlurFilter` forced fallback: soft intermediate alpha along a mask edge, opaque interior, transparent exterior, no inline style, zero blur draws hard/unfiltered, unsupported forced native not attempted on Safari.
6. Real `ProjectorShadow` with a disabled direction: completes without error, produces output, keeps `style.filter === ''`, preserves computed `invert(1)` in light-theme wrapper, cache hit does not redraw, fallback timing is reported.
7. All checks report `PASS` and `window.__CANVAS_FILTER_RESULTS__` has `failed: 0`.

If Safari remote automation is unavailable (requires user-enabled `safaridriver`), opening the harness manually is the evidence gate. Do not mark manual visual YouTube checks as passed from the harness alone.

### 3.3 Manual Safari / YouTube regression matrix

Build and launch the Safari app (`npm run build:web`, `npm run build:safari:app`, `npm start` or existing install workflow), reload YouTube, and verify:

| # | Scenario | Expected |
| --- | --- | --- |
| 1 | WebGL on; blur values `0, 1, 10, 30, 60, 100` changed live | Smooth glow; no double blur; blur 0 has no residual blur; no new banding/stripes compared with baseline. |
| 2 | Brightness, Contrast, Colors, Saturation sliders; HDR video + HDR filter sliders | Same live behaviour as before; no visual or console regressions. |
| 3 | WebGL off (Advanced → WebGL renderer, reload) | 2D projector runs; wrapper blur and colour filters work; switching back to WebGL works. |
| 4 | Directions: disable Top, Right, Bottom, Left individually and in combinations, WebGL on and off | Cut-out edges are softly blurred on Safari (new fix), geometry matches old shape; no errors. |
| 5 | Themes: light and dark (General → Appearance) with a direction disabled | Light theme shadow inversion still works; no opaque/tinted rectangle artefacts. |
| 6 | View modes: small, theater, fullscreen; resize window, scroll, toggle Fixed position | Ambient light repositions correctly; blur strength tracks size; shadow cut-outs remain aligned. |
| 7 | Lifecycle: reload, switch videos, pause/play, hide/show tab, enter/exit fullscreen | No new console errors/warnings; ambient light resumes; settings persist. |
| 8 | Performance: enable Stats → Framerates + Frametimes; toggle a direction while playing | No sustained frame-time regression vs baseline; direction toggle is a one-off cost, no per-frame CPU blur. |
| 9 | Out-of-scope smoke: options page, export/import settings, embedded video if reachable | Still work; no manifest/storage changes. |

Baseline for comparison: commit `861d1cb` build (recorded in `PROGRESS.md`); keep before/after screenshots in a temp folder if helpful. If a row cannot be tested, record `pending` and why.

## 4. Risk Register

| Risk | Mitigation | Gate |
| --- | --- | --- |
| Wrong CSS blur conversion | Unit tests + harness + screenshots | 3.1, 3.2, manual #1 |
| Theme inversion broken by inline filter | Offscreen path never writes inline style; harness checks computed style | 3.2, manual #5 |
| Shadow path refactor drift | Keep coordinates/order, parameterize only `ctx`; compare disabled-direction views | 3.2, manual #4 |
| CPU blur cost | Only on shadow cache miss; reusable buffers; timing recorded | 3.2, manual #8 |
| Future native Safari partial support | Render probe; forced fallback tests still run | 3.1, 3.2 |
| Subagent file conflicts | Disjoint ownership; orchestrator merges docs | `git diff --stat` review |
| Node 24 local vs engines 22.23.5 | No new deps; use Node 22-compatible APIs; record version | 3.1 |

## 5. Rollback

- No storage, manifest or dependency migrations are introduced.
- Rollback is a normal revert of the feature files: remove `canvas-filter*.js`, tests, docs and revert the two projector integrations. The existing ad-hoc Safari blur fallback can be restored from `00c6bf4`.
