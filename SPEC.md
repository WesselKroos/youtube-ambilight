# SPEC — Safari Canvas 2D Filter Compatibility

- **Status:** Approved for implementation
- **Target branch:** `safari`
- **Baseline commit:** `861d1cb` (Merge upstream develop into safari and resolve conflicts)
- **Scope:** Safari / WebKit only. Chromium and Firefox must keep their existing native behaviour.

## 1. Problem

WebKit does not implement `CanvasRenderingContext2D.filter`: assigning to the property is silently ignored. The extension relies on canvas-level blur in two rendering paths:

1. **`ProjectorWebGL` blur canvas** (`src/scripts/libs/projector-webgl.js`)
   - The WebGL projector draws its blurred frame into a visible 2D `<canvas>` (`blurCanvas`).
   - Commit `00c6bf4` already added an ad-hoc Safari fallback that applies a CSS `filter` to that visible canvas. The fallback works, but it is local, duplicates the `blur` calculation, and relies on `'filter' in blurCtx` instead of proving that the native API actually renders a filter.
2. **`ProjectorShadow` direction cut-outs** (`src/scripts/libs/projector-shadow.js`)
   - When a light direction is disabled, the shadow mask draws black cut-out polygons with `ctx.filter = blur(1.5px)` so their borders blend softly.
   - Safari ignores this filter, leaving hard cut-out edges.
   - A CSS element filter is not a valid fix here:
     - In WebGL mode the shadow canvas is a detached canvas (`SafeOffscreenCanvas` returns a DOM canvas on Safari) whose pixels are uploaded as a WebGL texture. CSS filters on detached canvases never affect those pixels.
     - In 2D mode the visible shadow canvas is styled by the theme (`.ambientlight__shadow { filter: invert(1) }` in light theme). An inline `style.filter` would override that theme filter. A CSS filter would also blur the already-drawn gradients, unlike `ctx.filter` which only filters newly drawn shapes.

There is no shared layer that makes canvas-level blur work consistently on Safari.

## 2. Goal

Introduce a small, reusable, Safari-compatible canvas-filter layer for the blur operations used by the extension:

- Use the native `CanvasRenderingContext2D.filter` only when it is proven to work.
- On Safari, apply a correct fallback depending on how the canvas output is consumed:
  - **Composited canvas (visible in the DOM):** CSS filter on the canvas element with canvas-pixel → CSS-pixel conversion.
  - **Offscreen canvas / texture source:** software Gaussian blur of the alpha mask on a scratch canvas, composited with `drawImage`.
- Integrate both existing call sites without changing user-facing settings, manifest, permissions, storage schema, or non-Safari behaviour.
- Verify with Node unit tests, a self-checking Safari harness, web/Xcode builds, and a manual Safari/YouTube regression matrix.

## 3. Non-Goals

- No new user-facing filter controls or presets.
- No migration of the wrapper CSS filters (`brightness`, `contrast`, `saturate`, blur in 2D mode) from `filterElem` to canvas contexts.
- No changes to WebGL shaders, `vibrance`, HDR handling, debanding, bar detection, settings menu, storage, or imports/exports.
- No changes to `manifest.json`, permissions, or extension resources.
- No changes to rendering behaviour on browsers with native canvas-filter support. The shared module is feature-detected, not user-agent-gated.
- No support for arbitrary CSS filter function lists. The only canvas-level filter used by the extension is `blur()`; the API is intentionally typed for blur and documented for future extension.

## 4. Design

### 4.1 Pure helpers — `src/scripts/libs/canvas-filter-core.js`

No DOM, browser or extension imports; directly importable by Node's test runner.

| Export | Contract |
| --- | --- |
| `formatBlurFilter(blurPx)` | Returns `'none'` for zero/non-positive/invalid values, otherwise `'blur(<n>px)'` with a CSS-safe (non-exponential) decimal number. |
| `resolveCssHeight(offsetHeight, styleHeight, bitmapHeight)` | Picks the first finite positive value from the rendered `offsetHeight`, inline CSS height string/number, and bitmap height; falls back to `1` if none are valid. |
| `getCssBlurFilter(blurPx, bitmapHeight, cssHeight)` | Returns `''` for zero/non-positive/invalid blur. For positive blur converts canvas pixels to CSS pixels via `blurPx * cssHeight / max(1, bitmapHeight)` and enforces a `0.5px` floor for any non-zero blur (preserving the existing Safari fallback behaviour). |
| `gaussianBlurAlpha(alpha, width, height, sigma, buffers?)` | Returns a new (or reused via `buffers`) `Uint8ClampedArray` with a separable Gaussian blur of the alpha plane. Uses zero padding outside the canvas, does not mutate the input, handles `sigma <= 0` as a copy, and allocates reusable `Float32Array`/output buffers when supplied. |

### 4.2 Browser layer — `src/scripts/libs/canvas-filter.js`

Imports only the pure helpers; safe to import in the Safari harness.

#### Native capability detection

`supportsNativeCanvasFilter()` performs a real render probe on two tiny detached canvases: draw an opaque source pixel, apply `brightness(0%)` on the destination context while drawing the source, and read the result. It returns `true` only if the drawn pixel was actually darkened. Result is cached. If the probe cannot run or throws, it conservatively returns `false` (fallback path).

#### `CompositedCanvasFilter`

Constructor: `new CompositedCanvasFilter(canvas, ctx, { forceFallback = false, getCssHeight } = {})`.

- Mode is `'native'` when `supportsNativeCanvasFilter()` is true and `forceFallback` is false; otherwise `'fallback'`.
- `setBlur(blurPx)`:
  - **Native:** clears any inline CSS filter on the canvas (prevents double filtering) and sets `ctx.filter = formatBlurFilter(blurPx)`.
  - **Fallback:** resolves the rendered CSS height through `getCssHeight?.() ?? resolveCssHeight(canvas.offsetHeight, undefined, canvas.height)`, sets `canvas.style.filter` and `canvas.style.webkitFilter` to `getCssBlurFilter(blurPx, canvas.height, cssHeight)`. Zero blur clears both style properties.
  - Stores the last applied key per mode and skips redundant DOM/context writes (avoids style recalculation on repeated rescales).
- `clear()` resets to no filter and clears the cached key.
- `mode` getter exposes `'native' | 'fallback'`.
- Layout reads happen only when `setBlur` is called (from `rescale`), never in the per-frame draw loop.

#### `OffscreenBlurFilter`

Constructor: `new OffscreenBlurFilter(canvas, ctx, { forceFallback = false } = {})`.

- `drawWithBlur(blurPx, drawFn)` where `drawFn(drawCtx)` must draw a black mask/alpha shapes:
  - Zero/invalid blur: calls `drawFn(ctx)` directly.
  - **Native:** saves the previous `ctx.filter`, sets `ctx.filter = formatBlurFilter(blurPx)`, calls `drawFn(ctx)`, and restores the previous filter in `finally`.
  - **Fallback:** lazily creates/reuses a scratch canvas and a `2d` context (`willReadFrequently: true` when supported) sized to the target canvas. Clears it, calls `drawFn(scratchCtx)`, reads its pixels, extracts alpha, runs `gaussianBlurAlpha` with `sigma = blurPx` and reusable buffers, writes blurred alpha back with black RGB, `putImageData` onto the scratch canvas, then composites it onto the target context with `drawImage(scratchCanvas, 0, 0)`.
  - Never touches `canvas.style.filter`, so theme `invert(1)` on `.ambientlight__shadow` is preserved.
  - Scratch canvas, image buffer and Gaussian workspace are created only when the fallback actually draws a non-zero blur.

### 4.3 Integration points

#### `src/scripts/libs/projector-webgl.js`

- Replace `this.supportsCanvasFilter` with a `CompositedCanvasFilter` instance created in `initBlurCtx()` (therefore recreated after blur-context loss/restore).
- Pass `getCssHeight` that mirrors the existing fallback chain: `resolveCssHeight(this.blurCanvas.offsetHeight, this.ambientlight?.projectorsElem?.style?.height, this.blurCanvas.height)`.
- In `rescale()`, after the blur canvas has been resized, call `this.blurFilter.setBlur(blurPx / this.blurCanvasScale)` and keep `blurCtx.globalCompositeOperation = 'copy'`.
- Keep Safari-only blur canvas scaling (`blurCanvasScale = 1`), image smoothing settings, bounds, transforms and `draw()` logic unchanged.

#### `src/scripts/libs/projector-shadow.js`

- Create an `OffscreenBlurFilter` in the constructor.
- In `rescale()`, compute the cut-out geometry as before and, only when at least one direction is disabled, wrap the existing cut-out path drawing in `this.blurFilter.drawWithBlur(blurSize, (ctx) => { ... })` (`blurSize = 1.5`, `blurGapBridge = 3`, overshoot `6`). Keep fill coordinates, cache key and early-return behaviour identical.
- No permanent `ctx.filter` or inline `style.filter` may remain after `rescale()`.

### 4.4 Invariants

1. Blur `0` never leaves a blur filter active (neither `ctx.filter` nor inline CSS).
2. A filter is never applied twice (native vs. CSS fallback, or `blurCanvas` CSS + `ctx.filter`).
3. `ProjectorShadow` output is identical to the old native path on non-Safari browsers, and gains the missing soft cut-out edges on Safari.
4. `ProjectorShadow` never sets inline `style.filter`; light-theme `invert(1)` remains effective.
5. Nothing is added to the per-frame WebGL draw path; shadow blur work happens only on `rescale()` cache misses when a direction is disabled.
6. Context loss/restore of the blur canvas recreates the filter controller and re-applies the filter on the next rescale.
7. No new runtime or dev dependencies; no manifest or storage changes.

## 5. Files

| File | Change |
| --- | --- |
| `src/scripts/libs/canvas-filter-core.js` | New pure helper module |
| `src/scripts/libs/canvas-filter.js` | New browser compatibility layer |
| `src/scripts/libs/projector-webgl.js` | Use `CompositedCanvasFilter` for blur canvas |
| `src/scripts/libs/projector-shadow.js` | Use `OffscreenBlurFilter` for direction cut-outs |
| `tests/canvas-filters/core.test.js` | Node unit tests (`node:test`) |
| `tests/canvas-filters/harness.html`, `harness.js` | Self-checking Safari browser harness |
| `package.json` | Add `test` script; no dependency changes |
| `SPEC.md`, `PLAN.md`, `PROGRESS.md` | Documentation |

## 6. Acceptance Criteria

- [ ] Unit tests cover formatting, CSS height/blur conversion (including floor, hidden layout and invalid inputs), and Gaussian blur invariants.
- [ ] Browser harness passes in real Safari (and can run against native-capable browsers via feature detection): detection, forced fallback, auto mode, offscreen soft edges, no inline `style.filter` on shadow, theme invert preservation, cache/no-error checks.
- [ ] `npm run build:web` succeeds; `dist/manifest.json` is byte-identical to baseline (`a4902688…`).
- [ ] `npm run build:safari:app` succeeds.
- [ ] Target-file ESLint passes with no new warnings/errors.
- [ ] Manual Safari/YouTube regression matrix from `PLAN.md` is executed or explicitly recorded as pending with reasons.
- [ ] WebGL blur (0–100), 2D fallback, colour/HDR filters, direction toggles, light/dark themes, views, resizing, settings persistence and console state show no regressions.

## 7. Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| Wrong canvas-px → CSS-px conversion changes blur strength | Pure tests for multiple sizes/hidden layout; preserve existing formula and 0.5px floor; compare screenshots on Safari. |
| Inline CSS filter breaks light-theme shadow inversion | Offscreen path never writes inline styles; harness checks computed `invert(1)` and empty inline filter. |
| Software blur slows down direction toggles | Runs only on `rescale` cache misses with disabled directions; reusable buffers; harness records timing; manual Frametimes check. |
| Refactoring cut-out paths changes geometry | Path coordinates/order unchanged, only drawing context parameterized; harness smoke + manual visual comparison with directions disabled. |
| Future Safari implements `ctx.filter` partially | Actual render probe cached; forced fallback tests still cover Safari path. |
| Subagent edits overlap | Disjoint file ownership per phase; API frozen after Phase 1; orchestrator is sole writer of docs and `package.json` conflicts. |
| Node version mismatch (`v24.14.0` local vs `engines: 22.23.5`) | No dependency changes; use APIs available in Node 22+ (`node:test`); record actual version in `PROGRESS.md`. |
