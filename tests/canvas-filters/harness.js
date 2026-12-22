// Self-checking Safari browser harness for the canvas-filter compatibility
// layer (SPEC.md §4, §6) and its ProjectorShadow integration.
//
// Run from the repo root:
//   python3 -m http.server 8000
//   open http://localhost:8000/tests/canvas-filters/harness.html
//
// The harness only uses the public exports frozen in SPEC.md §4.1–4.2 and the
// documented ProjectorShadow rescale contract; it never inspects private fields.

import {
  CompositedCanvasFilter,
  OffscreenBlurFilter,
  supportsNativeCanvasFilter,
} from '../../src/scripts/libs/canvas-filter.js';

// ---------------------------------------------------------------------------
// Result tracking and rendering
// ---------------------------------------------------------------------------

const results = [];
const resultsElem = document.getElementById('results');
const summaryElem = document.getElementById('summary');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertEqual(actual, expected, message) {
  if (!Object.is(actual, expected)) {
    throw new Error(
      `${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

function renderRow(result) {
  const row = document.createElement('div');
  row.className = `row ${result.status === 'PASS' ? 'pass' : 'fail'}`;
  row.dataset.status = result.status;

  const status = document.createElement('span');
  status.className = 'status';
  status.textContent = result.status;

  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = result.name;

  const details = document.createElement('div');
  details.className = 'details';
  details.textContent = result.details || '';

  row.append(status, name, details);
  resultsElem.appendChild(row);
}

async function runCheck(name, fn) {
  const result = { name, status: 'PASS', details: '' };
  try {
    const value = await fn();
    if (typeof value === 'string') {
      result.details = value;
    } else if (value && typeof value === 'object' && value.details) {
      result.details = String(value.details);
    }
  } catch (error) {
    result.status = 'FAIL';
    result.details =
      error && error.message ? error.message : `Thrown: ${String(error)}`;
    console.error(`[canvas-filter harness] FAIL: ${name}`, error);
  }
  results.push(result);
  renderRow(result);
  return result;
}

function finish() {
  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.length - passed;
  window.__CANVAS_FILTER_RESULTS__ = { passed, failed, results };

  const summaryText = `${
    failed === 0 ? 'PASS' : 'FAIL'
  } — ${passed}/${results.length} checks passed${
    failed ? `, ${failed} failed` : ''
  }`;
  summaryElem.textContent = summaryText;
  summaryElem.className = `summary ${failed === 0 ? 'pass' : 'fail'}`;

  const titleStatus = failed === 0 ? 'PASS' : 'FAIL';
  document.title = `${titleStatus} ${passed}/${results.length} — Canvas Filter Harness`;
  document.documentElement.dataset.harnessResult = failed === 0 ? 'pass' : 'fail';
  document.body.dataset.harnessResult = failed === 0 ? 'pass' : 'fail';
  document.body.dataset.harnessPassed = String(passed);
  document.body.dataset.harnessFailed = String(failed);

  clearTimeout(window.__HARNESS_BOOT_TIMER__);
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const PROJECTOR_SIZE = Object.freeze({ w: 640, h: 360 });
// Defaults from src/scripts/libs/settings-config.js; Top disabled so the
// cut-out drawing path is exercised.
const BASE_SHADOW_SETTINGS = Object.freeze({
  spreadFadeCurve: 35,
  spreadFadeStart: 15,
  directionTopEnabled: false,
  directionRightEnabled: true,
  directionBottomEnabled: true,
  directionLeftEnabled: true,
});

function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function get2d(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  return ctx;
}

// Safari/WebKit exposes `style.webkitFilter`; keep a getPropertyValue fallback
// so the same assertions also work on any browser that treats it as an alias.
function readInlineWebkitFilter(elem) {
  const style = elem.style;
  if (!style) return '';
  const direct = style.webkitFilter;
  if (typeof direct === 'string' && direct !== '') return direct;
  return style.getPropertyValue('-webkit-filter');
}

function readComputedFilter(elem) {
  const computed = getComputedStyle(elem);
  return computed.filter || computed.webkitFilter || '';
}

function readPixel(ctx, x, y) {
  const d = ctx.getImageData(x, y, 1, 1).data;
  return { r: d[0], g: d[1], b: d[2], a: d[3] };
}

function readRowAlpha(ctx, y, width) {
  const row = ctx.getImageData(0, y, width, 1).data;
  const alphas = new Array(width);
  for (let x = 0; x < width; x++) alphas[x] = row[x * 4 + 3];
  return alphas;
}

function summarizeRow(row, startX, endX) {
  return row.slice(startX, endX + 1).join(', ');
}

function countNonZeroAlpha(data) {
  let count = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 0) count++;
  }
  return count;
}

function countDifferentPixels(a, b) {
  assertEqual(a.length, b.length, 'pixel buffers must have equal length');
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (
      a[i] !== b[i] ||
      a[i + 1] !== b[i + 1] ||
      a[i + 2] !== b[i + 2] ||
      a[i + 3] !== b[i + 3]
    ) {
      count++;
    }
  }
  return count;
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

// Count pixels inside a soft transition band [startX..endX] of an alpha row.
function countTransitionPixels(row, startX, endX, lowExclusive, highExclusive) {
  let count = 0;
  for (let x = startX; x <= endX; x++) {
    const alpha = row[x];
    if (alpha > lowExclusive && alpha < highExclusive) count++;
  }
  return count;
}

function createCountingStyle() {
  let filter = '';
  let webkitFilter = '';
  const writes = { filter: 0, webkitFilter: 0 };
  const style = {
    get filter() {
      return filter;
    },
    set filter(value) {
      writes.filter++;
      filter = String(value);
    },
    get webkitFilter() {
      return webkitFilter;
    },
    set webkitFilter(value) {
      writes.webkitFilter++;
      webkitFilter = String(value);
    },
  };
  return { style, writes };
}

function assertNoActiveCtxFilter(ctx, label) {
  const value = ctx.filter;
  assert(
    value == null || value === '' || value === 'none',
    `${label}: ctx.filter must not retain a filter, got ${JSON.stringify(value)}`,
  );
}

function spyOnClearRect(ctx) {
  const original = ctx.clearRect;
  if (typeof original !== 'function') return null;
  let calls = 0;
  try {
    ctx.clearRect = function (...args) {
      calls++;
      return original.apply(this, args);
    };
    if (ctx.clearRect === original) return null;
    return {
      get count() {
        return calls;
      },
      restore() {
        try {
          delete ctx.clearRect;
        } catch {
          ctx.clearRect = original;
        }
      },
    };
  } catch {
    return null;
  }
}

let projectorShadowModulePromise;
function loadProjectorShadow() {
  if (!projectorShadowModulePromise) {
    projectorShadowModulePromise = import(
      '../../src/scripts/libs/projector-shadow.js'
    ).then((module) => module.default);
  }
  return projectorShadowModulePromise;
}

// Independent raw render probe (does NOT call the module helper) so check 1
// can catch a module detection result stuck true or false.
function runIndependentNativeCanvasFilterProbe() {
  const source = createCanvas(1, 1);
  const target = createCanvas(1, 1);
  const sourceCtx = get2d(source);
  const targetCtx = get2d(target);
  sourceCtx.fillStyle = '#ffffff';
  sourceCtx.fillRect(0, 0, 1, 1);
  targetCtx.filter = 'brightness(0%)';
  targetCtx.drawImage(source, 0, 0);
  const pixel = targetCtx.getImageData(0, 0, 1, 1).data;
  return pixel[3] > 0 && pixel[0] < 128 && pixel[1] < 128 && pixel[2] < 128;
}

// ---------------------------------------------------------------------------
// a. Environment & native detection
// ---------------------------------------------------------------------------

function checkEnvironment() {
  const ua = navigator.userAgent;
  const nativeSupport = supportsNativeCanvasFilter();
  assertEqual(
    typeof nativeSupport,
    'boolean',
    'supportsNativeCanvasFilter() must return a boolean',
  );
  const referenceSupport = runIndependentNativeCanvasFilterProbe();
  assertEqual(
    nativeSupport,
    referenceSupport,
    'supportsNativeCanvasFilter() must match the independent render probe',
  );

  const probeCtx = get2d(createCanvas(8, 8));
  const hasFilterProperty = 'filter' in probeCtx;
  let readback = 'n/a';
  if (hasFilterProperty) {
    try {
      probeCtx.filter = 'blur(2px)';
      readback = String(probeCtx.filter);
    } catch (error) {
      readback = `throws: ${error.message}`;
    }
  }
  if (nativeSupport) {
    assert(
      hasFilterProperty,
      "native support probe returned true but 'filter' in ctx is false",
    );
  }

  return {
    details:
      `User-Agent: ${ua}\n` +
      `supportsNativeCanvasFilter() = ${nativeSupport}\n` +
      `independent render probe = ${referenceSupport}\n` +
      `'filter' in ctx = ${hasFilterProperty} (reported separately; Safari may expose/accept the property while the render probe is false)\n` +
      `ctx.filter readback after assigning 'blur(2px)': ${readback}`,
  };
}

// ---------------------------------------------------------------------------
// b. CompositedCanvasFilter forced fallback
// ---------------------------------------------------------------------------

function checkCompositedForcedFallback() {
  const canvas = createCanvas(200, 100);
  canvas.style.width = '200px';
  canvas.style.height = '50px';
  canvas.style.position = 'fixed';
  canvas.style.left = '-10000px';
  canvas.style.top = '0';
  document.body.appendChild(canvas);

  try {
    const renderedHeight = canvas.offsetHeight;
    assertEqual(renderedHeight, 50, 'test canvas offsetHeight must be 50px');

    const ctx = get2d(canvas);
    const filter = new CompositedCanvasFilter(canvas, ctx, {
      forceFallback: true,
    });
    assertEqual(filter.mode, 'fallback', 'forced fallback mode');

    // 10 canvas px at height 100 on a 50px CSS box => 5 CSS px.
    filter.setBlur(10);
    assertEqual(
      canvas.style.filter,
      'blur(5px)',
      'fallback style.filter converts canvas px to CSS px',
    );
    assertEqual(
      readInlineWebkitFilter(canvas),
      'blur(5px)',
      'fallback webkitFilter mirrors style.filter',
    );
    const computed = readComputedFilter(canvas);
    assert(
      computed.includes('blur(5px)'),
      `computed CSS filter should include blur(5px), got "${computed}"`,
    );

    // Tiny non-zero blur (0.01 * 50 / 100 = 0.005px) hits the 0.5px floor.
    filter.setBlur(0.01);
    assertEqual(
      canvas.style.filter,
      'blur(0.5px)',
      'tiny non-zero blur floors at 0.5px in style.filter',
    );
    assertEqual(
      readInlineWebkitFilter(canvas),
      'blur(0.5px)',
      'tiny non-zero blur floors at 0.5px in webkitFilter',
    );

    // Zero blur clears both inline properties.
    filter.setBlur(0);
    assertEqual(canvas.style.filter, '', 'zero blur clears style.filter');
    assertEqual(
      readInlineWebkitFilter(canvas),
      '',
      'zero blur clears webkitFilter',
    );

    // Non-positive / invalid blur also clears.
    filter.setBlur(10);
    filter.setBlur(-3);
    assertEqual(
      canvas.style.filter,
      '',
      'negative blur clears style.filter',
    );
    assertEqual(
      readInlineWebkitFilter(canvas),
      '',
      'negative blur clears webkitFilter',
    );
    filter.setBlur(10);
    filter.setBlur(NaN);
    assertEqual(canvas.style.filter, '', 'NaN blur clears style.filter');

    // Detached/hidden canvas has offsetHeight 0 and falls back to bitmap height.
    const detached = createCanvas(200, 100);
    const detachedCtx = get2d(detached);
    assertEqual(
      detached.offsetHeight,
      0,
      'detached canvas offsetHeight must be 0',
    );
    const detachedFilter = new CompositedCanvasFilter(detached, detachedCtx, {
      forceFallback: true,
    });
    detachedFilter.setBlur(10);
    assertEqual(
      detached.style.filter,
      'blur(10px)',
      'hidden layout uses bitmap height (100) for conversion',
    );

    // Explicit getCssHeight hook overrides layout lookup.
    const custom = createCanvas(200, 100);
    const customCtx = get2d(custom);
    const customFilter = new CompositedCanvasFilter(custom, customCtx, {
      forceFallback: true,
      getCssHeight: () => 25,
    });
    customFilter.setBlur(10);
    assertEqual(
      custom.style.filter,
      'blur(2.5px)',
      'getCssHeight override used for conversion (10 * 25 / 100 = 2.5)',
    );
    customFilter.clear();
    assertEqual(
      custom.style.filter,
      '',
      'clear() clears style.filter after blur',
    );
    assertEqual(
      readInlineWebkitFilter(custom),
      '',
      'clear() clears webkitFilter after blur',
    );

    assert(
      !String(ctx.filter).includes('blur'),
      `fallback mode must not set ctx.filter, got "${ctx.filter}"`,
    );

    return (
      'offsetHeight=50, height=100 => blur(10)=blur(5px) on filter + webkitFilter (computed CSS filter: ' +
      `${computed}); blur(0.01)=blur(0.5px) floor; zero/negative/NaN clear both; ` +
      'detached height=100 => blur(10px); getCssHeight=25 => blur(2.5px); clear() resets.'
    );
  } finally {
    canvas.remove();
  }
}

function checkCompositedNoRedundantWrites() {
  const { style, writes } = createCountingStyle();
  const fakeCanvas = {
    width: 200,
    height: 100,
    offsetHeight: 50,
    style,
  };
  const fakeCtx = { filter: 'none' };
  const filter = new CompositedCanvasFilter(fakeCanvas, fakeCtx, {
    forceFallback: true,
  });
  assertEqual(filter.mode, 'fallback', 'forced fallback mode on fake canvas');

  filter.setBlur(10);
  assertEqual(style.filter, 'blur(5px)', 'first setBlur(10) writes style.filter');
  assertEqual(
    style.webkitFilter,
    'blur(5px)',
    'first setBlur(10) writes webkitFilter',
  );
  assertEqual(writes.filter, 1, 'first setBlur(10) writes style.filter once');
  assertEqual(
    writes.webkitFilter,
    1,
    'first setBlur(10) writes webkitFilter once',
  );

  filter.setBlur(10);
  assertEqual(
    writes.filter,
    1,
    'repeated identical setBlur(10) must not rewrite style.filter',
  );
  assertEqual(
    writes.webkitFilter,
    1,
    'repeated identical setBlur(10) must not rewrite webkitFilter',
  );

  filter.setBlur(20);
  assertEqual(style.filter, 'blur(10px)', 'changed blur updates style.filter');
  assertEqual(writes.filter, 2, 'changed blur writes style.filter once');
  assertEqual(writes.webkitFilter, 2, 'changed blur writes webkitFilter once');

  filter.setBlur(20);
  assertEqual(writes.filter, 2, 'repeated changed blur does not rewrite');
  assertEqual(
    writes.webkitFilter,
    2,
    'repeated changed blur does not rewrite webkitFilter',
  );

  filter.setBlur(0);
  assertEqual(style.filter, '', 'zero blur clears style.filter');
  assertEqual(style.webkitFilter, '', 'zero blur clears webkitFilter');
  assertEqual(writes.filter, 3, 'zero blur writes style.filter once');
  assertEqual(writes.webkitFilter, 3, 'zero blur writes webkitFilter once');

  filter.setBlur(0);
  assertEqual(
    writes.filter,
    3,
    'repeated zero blur must not rewrite style.filter',
  );
  assertEqual(
    writes.webkitFilter,
    3,
    'repeated zero blur must not rewrite webkitFilter',
  );

  // clear() resets the cached key so the next setBlur writes again.
  filter.setBlur(10); // write #4
  filter.clear(); // write #5
  assertEqual(style.filter, '', 'clear() clears style.filter');
  assertEqual(style.webkitFilter, '', 'clear() clears webkitFilter');
  assertEqual(writes.filter, 5, 'clear() writes style.filter once');
  assertEqual(writes.webkitFilter, 5, 'clear() writes webkitFilter once');
  filter.setBlur(10); // write #6
  assertEqual(
    writes.filter,
    6,
    'setBlur after clear() writes style.filter again',
  );
  assertEqual(
    writes.webkitFilter,
    6,
    'setBlur after clear() writes webkitFilter again',
  );
  assertEqual(fakeCtx.filter, 'none', 'fallback never writes ctx.filter');

  return (
    'writes for sequence setBlur(10,10,20,20,0,0) = ' +
    `filter:${3}, webkitFilter:${3}; after clear()+setBlur(10) = ` +
    `filter:${writes.filter}, webkitFilter:${writes.webkitFilter} (expected 6/6); ` +
    'ctx.filter untouched.'
  );
}

// ---------------------------------------------------------------------------
// c. CompositedCanvasFilter auto mode
// ---------------------------------------------------------------------------

function checkCompositedAutoMode() {
  const canvas = createCanvas(200, 100);
  canvas.style.width = '200px';
  canvas.style.height = '50px';
  canvas.style.position = 'fixed';
  canvas.style.left = '-10000px';
  canvas.style.top = '0';
  document.body.appendChild(canvas);

  try {
    const ctx = get2d(canvas);
    const native = supportsNativeCanvasFilter();
    const filter = new CompositedCanvasFilter(canvas, ctx);
    assertEqual(
      filter.mode,
      native ? 'native' : 'fallback',
      'auto mode must match supportsNativeCanvasFilter()',
    );

    if (native) {
      canvas.style.filter = 'blur(999px)';
      canvas.style.webkitFilter = 'blur(999px)';
      filter.setBlur(10);
      assertEqual(
        ctx.filter,
        'blur(10px)',
        'native auto mode sets ctx.filter to blur(10px)',
      );
      assertEqual(
        canvas.style.filter,
        '',
        'native auto mode clears stale inline style.filter',
      );
      assertEqual(
        readInlineWebkitFilter(canvas),
        '',
        'native auto mode clears stale inline webkitFilter',
      );

      filter.setBlur(0);
      assertEqual(
        ctx.filter,
        'none',
        'native auto mode zero blur sets ctx.filter to none',
      );
      assertEqual(
        canvas.style.filter,
        '',
        'native auto mode zero blur keeps style.filter cleared',
      );
      assertEqual(
        readInlineWebkitFilter(canvas),
        '',
        'native auto mode zero blur keeps webkitFilter cleared',
      );
      return 'auto mode = native: stale inline CSS cleared, ctx.filter blur(10px) -> none, zero leaves inline styles empty.';
    }

    const beforeCtxFilter = ctx.filter;
    filter.setBlur(10);
    assertEqual(
      ctx.filter,
      beforeCtxFilter,
      'fallback auto mode must not modify ctx.filter',
    );
    assert(
      !String(ctx.filter).includes('blur'),
      `fallback auto mode ctx.filter must not contain blur, got "${ctx.filter}"`,
    );
    assertEqual(
      canvas.style.filter,
      'blur(5px)',
      'fallback auto mode sets only style.filter = blur(5px)',
    );
    assertEqual(
      readInlineWebkitFilter(canvas),
      'blur(5px)',
      'fallback auto mode sets only webkitFilter = blur(5px)',
    );

    filter.setBlur(0);
    assertEqual(
      canvas.style.filter,
      '',
      'fallback auto mode zero blur clears style.filter',
    );
    assertEqual(
      readInlineWebkitFilter(canvas),
      '',
      'fallback auto mode zero blur clears webkitFilter',
    );
    assertEqual(
      ctx.filter,
      beforeCtxFilter,
      'fallback auto mode zero blur leaves ctx.filter unchanged',
    );

    return `auto mode = fallback: inline style.filter/webkitFilter = blur(5px) then cleared; ctx.filter unchanged ("${String(ctx.filter)}").`;
  } finally {
    canvas.remove();
  }
}

// ---------------------------------------------------------------------------
// d. CompositedCanvasFilter auto mode: filter survives canvas resize
// ---------------------------------------------------------------------------

function checkCompositedResizeReappliesFilter() {
  const canvas = createCanvas(200, 100);
  canvas.style.width = '200px';
  canvas.style.height = '50px';
  canvas.style.position = 'fixed';
  canvas.style.left = '-10000px';
  canvas.style.top = '0';
  document.body.appendChild(canvas);

  try {
    const ctx = get2d(canvas);
    const native = supportsNativeCanvasFilter();
    const filter = new CompositedCanvasFilter(canvas, ctx);
    assertEqual(
      filter.mode,
      native ? 'native' : 'fallback',
      'auto mode must match supportsNativeCanvasFilter()',
    );

    if (native) {
      filter.setBlur(4);
      assertEqual(
        ctx.filter,
        'blur(4px)',
        'native resize check: setBlur(4) sets ctx.filter to blur(4px)',
      );
      assertEqual(
        canvas.style.filter,
        '',
        'native resize check: style.filter is cleared',
      );
      assertEqual(
        readInlineWebkitFilter(canvas),
        '',
        'native resize check: webkitFilter is cleared',
      );

      // Assigning canvas.width resets the 2D context state, including
      // ctx.filter, even when the next setBlur uses the same blur value.
      canvas.width = canvas.width + 1;
      filter.setBlur(4);
      assertEqual(
        ctx.filter,
        'blur(4px)',
        'native resize check: setBlur(4) re-applies ctx.filter after canvas resize',
      );
      assertEqual(
        canvas.style.filter,
        '',
        'native resize check: style.filter stays cleared after resize',
      );
      assertEqual(
        readInlineWebkitFilter(canvas),
        '',
        'native resize check: webkitFilter stays cleared after resize',
      );

      return (
        'auto mode = native: setBlur(4) sets ctx.filter = blur(4px); ' +
        'canvas.width += 1 resets context state and repeated setBlur(4) ' +
        're-applies blur(4px); inline styles stay cleared.'
      );
    }

    const expectedFilter = 'blur(2px)';
    filter.setBlur(4);
    assertEqual(
      canvas.style.filter,
      expectedFilter,
      'fallback resize check: setBlur(4) sets style.filter = blur(2px)',
    );
    assertEqual(
      readInlineWebkitFilter(canvas),
      expectedFilter,
      'fallback resize check: setBlur(4) sets webkitFilter = blur(2px)',
    );

    canvas.width = canvas.width + 1;
    filter.setBlur(4);
    const afterFilter = canvas.style.filter;
    assert(
      afterFilter !== '' && afterFilter === expectedFilter,
      `fallback resize check: style.filter must stay applied as ${expectedFilter}, got "${afterFilter}"`,
    );
    const afterWebkitFilter = readInlineWebkitFilter(canvas);
    assert(
      afterWebkitFilter !== '' && afterWebkitFilter === expectedFilter,
      `fallback resize check: webkitFilter must stay applied as ${expectedFilter}, got "${afterWebkitFilter}"`,
    );

    return (
      `auto mode = fallback: setBlur(4) sets style.filter/webkitFilter = ${expectedFilter}; ` +
      `canvas.width += 1 and repeated setBlur(4) keep ${afterFilter}.`
    );
  } finally {
    canvas.remove();
  }
}

// ---------------------------------------------------------------------------
// e. OffscreenBlurFilter forced fallback
// ---------------------------------------------------------------------------

function checkOffscreenForcedFallback() {
  const canvas = createCanvas(64, 64);
  const ctx = get2d(canvas);
  const filter = new OffscreenBlurFilter(canvas, ctx, { forceFallback: true });
  assertEqual(filter.mode, 'fallback', 'forced fallback mode');

  let drawCtx = null;
  filter.drawWithBlur(1.5, (c) => {
    drawCtx = c;
    c.fillStyle = '#000';
    c.fillRect(16, 16, 32, 32);
  });
  assert(drawCtx, 'draw callback was invoked');

  const data = ctx.getImageData(0, 0, 64, 64).data;
  const alphaAt = (x, y) => data[(y * 64 + x) * 4 + 3];
  const rgbAt = (x, y) => {
    const i = (y * 64 + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };

  const centerAlpha = alphaAt(32, 32);
  assert(
    centerAlpha >= 250,
    `interior alpha should be near 255, got ${centerAlpha}`,
  );
  assertEqual(alphaAt(2, 2), 0, 'far exterior top-left alpha must be 0');
  assertEqual(alphaAt(61, 61), 0, 'far exterior bottom-right alpha must be 0');
  assertEqual(
    alphaAt(10, 32),
    0,
    'exterior outside the Gaussian radius must be 0',
  );

  // Softness: scan across the left edge of the rect on row 32.
  const edgeAlphas = [];
  for (let x = 11; x <= 20; x++) edgeAlphas.push(alphaAt(x, 32));
  const intermediate = edgeAlphas.filter((a) => a > 0 && a < 255);
  assert(
    intermediate.length >= 2,
    `blurred edge needs >=2 intermediate alpha pixels, got [${edgeAlphas.join(', ')}]`,
  );
  assert(
    edgeAlphas[edgeAlphas.length - 1] >= 250,
    `interior side of edge should be opaque, got ${edgeAlphas[edgeAlphas.length - 1]}`,
  );
  assert(
    alphaAt(14, 32) > 0 && alphaAt(14, 32) < 255,
    `expected soft alpha just outside the original rect at x=14, got ${alphaAt(14, 32)}`,
  );

  assertEqual(
    rgbAt(32, 32).join(','),
    '0,0,0',
    'opaque interior RGB must stay black',
  );
  const edgeIntermediateX = 11 + edgeAlphas.findIndex((a) => a > 0 && a < 255);
  assertEqual(
    rgbAt(edgeIntermediateX, 32).join(','),
    '0,0,0',
    'intermediate edge RGB must stay black',
  );

  assertEqual(
    canvas.style.filter,
    '',
    'target inline style.filter must stay empty',
  );
  assertEqual(
    readInlineWebkitFilter(canvas),
    '',
    'target inline webkitFilter must stay empty',
  );
  assertEqual(canvas.style.cssText, '', 'target inline style untouched');

  // Guarded canvas proves the fallback never performs any style writes either.
  const guarded = createCountingStyle();
  const guardedCanvas = { width: 64, height: 64, style: guarded.style };
  const guardedFilter = new OffscreenBlurFilter(guardedCanvas, ctx, {
    forceFallback: true,
  });
  guardedFilter.drawWithBlur(1.5, (c) => {
    c.fillStyle = '#000';
    c.fillRect(16, 16, 32, 32);
  });
  assertEqual(
    guarded.writes.filter,
    0,
    'fallback draw must never write style.filter',
  );
  assertEqual(
    guarded.writes.webkitFilter,
    0,
    'fallback draw must never write style.webkitFilter',
  );

  // Repeated call reuses scratch and clears stale scratch content.
  ctx.clearRect(0, 0, 64, 64);
  filter.drawWithBlur(1.5, (c) => {
    c.fillStyle = '#000';
    c.fillRect(4, 4, 8, 8);
  });
  const reuseData = ctx.getImageData(0, 0, 64, 64).data;
  const reuseAlpha = (x, y) => reuseData[(y * 64 + x) * 4 + 3];
  assert(
    reuseAlpha(8, 8) >= 250,
    `second draw new rect should be opaque, got ${reuseAlpha(8, 8)}`,
  );
  assertEqual(
    reuseAlpha(32, 32),
    0,
    'second draw must clear scratch (old center rect area transparent)',
  );

  // Scratch follows target dimension changes.
  canvas.width = 32;
  canvas.height = 48;
  ctx.clearRect(0, 0, 32, 48);
  filter.drawWithBlur(1, (c) => {
    c.fillStyle = '#000';
    c.fillRect(8, 12, 16, 24);
  });
  const resizedData = ctx.getImageData(0, 0, 32, 48).data;
  assert(
    resizedData[(24 * 32 + 16) * 4 + 3] >= 250,
    'scratch resized to new target dimensions and rendered',
  );
  assertEqual(
    canvas.style.filter,
    '',
    'resized fallback draw keeps inline style.filter empty',
  );

  return (
    `center alpha=${centerAlpha}, exterior alpha=0, edge row32 x=11..20=[${edgeAlphas.join(', ')}] ` +
    `(${intermediate.length} intermediate), RGB black; style writes=0; ` +
    'repeat call + resize reuse/resize scratch correctly.'
  );
}

function checkOffscreenFallbackEdgeCases() {
  // Zero blur draws directly onto the target with a hard edge.
  const canvas = createCanvas(64, 64);
  const ctx = get2d(canvas);
  const filter = new OffscreenBlurFilter(canvas, ctx, { forceFallback: true });
  let zeroCtx = null;
  filter.drawWithBlur(0, (c) => {
    zeroCtx = c;
    c.fillStyle = '#000';
    c.fillRect(10, 10, 20, 20);
  });
  assert(
    zeroCtx === ctx,
    'zero blur must invoke drawFn with the target context',
  );
  const zeroData = ctx.getImageData(0, 0, 64, 64).data;
  const zeroAlpha = (x, y) => zeroData[(y * 64 + x) * 4 + 3];
  assertEqual(zeroAlpha(9, 15), 0, 'zero blur left of rect transparent');
  assertEqual(zeroAlpha(10, 15), 255, 'zero blur first rect column opaque');
  assertEqual(zeroAlpha(29, 15), 255, 'zero blur last rect column opaque');
  assertEqual(zeroAlpha(30, 15), 0, 'zero blur right of rect transparent');
  assertEqual(
    canvas.style.filter,
    '',
    'zero blur leaves target style.filter empty',
  );

  // Invalid blur (NaN) also bypasses blurring and draws directly.
  ctx.clearRect(0, 0, 64, 64);
  let nanCtx = null;
  filter.drawWithBlur(NaN, (c) => {
    nanCtx = c;
    c.fillStyle = '#000';
    c.fillRect(10, 10, 20, 20);
  });
  assert(
    nanCtx === ctx,
    'NaN blur must invoke drawFn with the target context',
  );
  const nanData = ctx.getImageData(0, 0, 64, 64).data;
  assertEqual(
    nanData[(15 * 64 + 9) * 4 + 3],
    0,
    'NaN blur left of rect transparent',
  );
  assertEqual(
    nanData[(15 * 64 + 10) * 4 + 3],
    255,
    'NaN blur rect opaque (unfiltered)',
  );
  assertEqual(
    nanData[(15 * 64 + 30) * 4 + 3],
    0,
    'NaN blur right of rect transparent',
  );

  // Zero-sized target hangs guard: must not throw or invoke drawFn.
  for (const [w, h] of [
    [0, 64],
    [64, 0],
  ]) {
    const zeroCanvas = createCanvas(64, 64);
    const zeroTargetCtx = get2d(zeroCanvas);
    zeroCanvas.width = w;
    zeroCanvas.height = h;
    const zeroSizeFilter = new OffscreenBlurFilter(zeroCanvas, zeroTargetCtx, {
      forceFallback: true,
    });
    let called = false;
    let thrown = null;
    try {
      zeroSizeFilter.drawWithBlur(1.5, (c) => {
        called = true;
        c.fillStyle = '#000';
        c.fillRect(0, 0, 8, 8);
      });
    } catch (error) {
      thrown = error;
    }
    assert(
      !thrown,
      `zero-size target (${w}x${h}) guard threw: ${thrown && thrown.message}`,
    );
    assert(!called, `zero-size target (${w}x${h}) must not invoke drawFn`);
  }

  // drawFn throwing during fallback propagates and leaves target untouched.
  const target = createCanvas(64, 64);
  const targetCtx = get2d(target);
  targetCtx.fillStyle = 'rgb(255, 0, 0)';
  targetCtx.fillRect(0, 0, 64, 64);
  const targetFilter = new OffscreenBlurFilter(target, targetCtx, {
    forceFallback: true,
  });
  const beforePixels = new Uint8ClampedArray(
    targetCtx.getImageData(0, 0, 64, 64).data,
  );
  const beforeCtxFilter = targetCtx.filter;
  let caught = null;
  try {
    targetFilter.drawWithBlur(1.5, (c) => {
      c.fillStyle = '#000';
      c.fillRect(8, 8, 16, 16);
      throw new Error('intentional fallback draw failure');
    });
  } catch (error) {
    caught = error;
  }
  assert(
    caught && caught.message === 'intentional fallback draw failure',
    `fallback drawFn error must propagate, got ${caught && caught.message}`,
  );
  const afterPixels = targetCtx.getImageData(0, 0, 64, 64).data;
  assert(
    sameBytes(beforePixels, afterPixels),
    'failed fallback draw must leave target pixels unchanged',
  );
  assertEqual(
    targetCtx.filter,
    beforeCtxFilter,
    'failed fallback draw must leave ctx.filter unchanged',
  );
  assertEqual(
    target.style.filter,
    '',
    'failed fallback draw must leave style.filter empty',
  );

  // The same filter instance remains usable after a failed draw.
  targetFilter.drawWithBlur(1.5, (c) => {
    c.fillStyle = '#000';
    c.fillRect(24, 24, 16, 16);
  });
  const recoveredData = targetCtx.getImageData(0, 0, 64, 64).data;
  const center = (32 * 64 + 32) * 4;
  assertEqual(
    recoveredData[center],
    0,
    'subsequent draw after failure composites black onto target',
  );
  assertEqual(
    recoveredData[center + 3],
    255,
    'subsequent draw after failure keeps target opaque',
  );

  return (
    'zero/NaN blur draws directly on target ctx with hard edge alpha 0->255; ' +
    '0x64 and 64x0 targets guarded (no throw, no drawFn call); ' +
    'fallback drawFn throw propagates, target pixels/RGBA and style untouched, ' +
    'and the filter still works afterwards.'
  );
}

// ---------------------------------------------------------------------------
// f. OffscreenBlurFilter auto mode
// ---------------------------------------------------------------------------

function checkOffscreenAutoMode() {
  const canvas = createCanvas(64, 64);
  const ctx = get2d(canvas);
  const native = supportsNativeCanvasFilter();
  const filter = new OffscreenBlurFilter(canvas, ctx);
  assertEqual(
    filter.mode,
    native ? 'native' : 'fallback',
    'auto mode must match supportsNativeCanvasFilter()',
  );

  let filterDuringDraw = null;
  let callbackCtx = null;
  filter.drawWithBlur(1.5, (c) => {
    callbackCtx = c;
    if (native) filterDuringDraw = ctx.filter;
    c.fillStyle = '#000';
    c.fillRect(16, 16, 32, 32);
  });

  assertEqual(
    canvas.style.filter,
    '',
    'auto mode leaves inline style.filter empty',
  );
  assertEqual(
    readInlineWebkitFilter(canvas),
    '',
    'auto mode leaves inline webkitFilter empty',
  );

  const data = ctx.getImageData(0, 0, 64, 64).data;
  const alphaAt = (x, y) => data[(y * 64 + x) * 4 + 3];
  const centerAlpha = alphaAt(32, 32);
  assert(
    centerAlpha > 0,
    `auto mode render must not be empty (center alpha ${centerAlpha})`,
  );

  if (native) {
    assert(
      callbackCtx === ctx,
      'native auto mode must draw directly on the target context',
    );
    assert(
      String(filterDuringDraw).includes('blur') &&
        String(filterDuringDraw).includes('1.5'),
      `native auto mode must set ctx.filter during draw, got "${filterDuringDraw}"`,
    );
    assertEqual(
      ctx.filter,
      'none',
      'native auto mode restores ctx.filter to none after draw',
    );

    // Non-default previous filter is restored even when drawFn throws.
    ctx.filter = 'contrast(50%)';
    const previousFilter = ctx.filter;
    let caught = null;
    try {
      filter.drawWithBlur(1.5, () => {
        throw new Error('intentional native draw failure');
      });
    } catch (error) {
      caught = error;
    }
    assert(
      caught && caught.message === 'intentional native draw failure',
      `native auto mode must propagate drawFn errors, got ${caught && caught.message}`,
    );
    assertEqual(
      ctx.filter,
      previousFilter,
      'native auto mode restores previous ctx.filter in finally',
    );

    ctx.filter = 'none';
    ctx.clearRect(0, 0, 64, 64);
    let zeroCtx = null;
    filter.drawWithBlur(0, (c) => {
      zeroCtx = c;
      c.fillStyle = '#000';
      c.fillRect(16, 16, 32, 32);
    });
    assert(
      zeroCtx === ctx,
      'native auto mode zero blur draws directly on target context',
    );
    assertEqual(
      ctx.filter,
      'none',
      'native auto mode zero blur leaves ctx.filter none',
    );

    return `auto mode = native: center alpha=${centerAlpha}, ctx.filter during draw="${filterDuringDraw}", restored to none and to "${previousFilter}" on throw; inline styles empty.`;
  }

  // Fallback auto mode: same soft edge as forced fallback.
  const row = readRowAlpha(ctx, 32, 64);
  const edgeAlphas = row.slice(11, 21);
  const intermediate = edgeAlphas.filter((a) => a > 0 && a < 255);
  assert(
    intermediate.length >= 2,
    `auto fallback edge must be soft, got [${edgeAlphas.join(', ')}]`,
  );
  assert(
    centerAlpha >= 250,
    `auto fallback interior should be opaque, got ${centerAlpha}`,
  );
  assert(
    !String(ctx.filter).includes('blur'),
    `auto fallback must not leave ctx.filter blur, got "${ctx.filter}"`,
  );

  // Zero blur draws directly with a hard edge and leaves no filter behind.
  ctx.clearRect(0, 0, 64, 64);
  let zeroCtx = null;
  filter.drawWithBlur(0, (c) => {
    zeroCtx = c;
    c.fillStyle = '#000';
    c.fillRect(16, 16, 32, 32);
  });
  assert(
    zeroCtx === ctx,
    'fallback auto mode zero blur invokes drawFn with target context',
  );
  assertEqual(
    readPixel(ctx, 15, 32).a,
    0,
    'fallback auto mode zero blur leaves hard edge outside',
  );
  assertEqual(
    readPixel(ctx, 16, 32).a,
    255,
    'fallback auto mode zero blur leaves hard edge inside',
  );
  assertEqual(
    canvas.style.filter,
    '',
    'fallback auto mode zero blur keeps style.filter empty',
  );

  return `auto mode = fallback: center alpha=${centerAlpha}, edge row32 x=11..20=[${edgeAlphas.join(', ')}] (${intermediate.length} intermediate); zero blur direct hard edge; inline styles empty.`;
}

// ---------------------------------------------------------------------------
// g. Real ProjectorShadow integration
// ---------------------------------------------------------------------------

async function checkProjectorShadowLifecycle() {
  const ProjectorShadow = await loadProjectorShadow();
  const settings = { ...BASE_SHADOW_SETTINGS };
  const domShadow = new ProjectorShadow(false);
  assert(
    domShadow.elem instanceof HTMLCanvasElement,
    'ProjectorShadow(false) must create a DOM canvas',
  );
  assertEqual(domShadow.elem.parentNode, null, 'DOM shadow starts detached');

  const clearSpy = spyOnClearRect(domShadow.ctx);
  try {
    // Exact prompt/example geometry: scale 1:1, 640x360 projector.
    domShadow.rescale({ x: 1, y: 1 }, { ...PROJECTOR_SIZE }, settings);
    assertEqual(domShadow.elem.width, 512, 'scale 1:1 canvas width is 512');
    assertEqual(domShadow.elem.height, 512, 'scale 1:1 canvas height is 512');
    assertEqual(
      domShadow.elem.style.filter,
      '',
      'scale 1:1 inline style.filter stays empty',
    );
    assertEqual(
      readInlineWebkitFilter(domShadow.elem),
      '',
      'scale 1:1 inline webkitFilter stays empty',
    );
    assertNoActiveCtxFilter(domShadow.ctx, 'scale 1:1 DOM shadow');
    const smokeVisible = countNonZeroAlpha(
      domShadow.ctx.getImageData(0, 0, 512, 512).data,
    );
    assert(
      smokeVisible > 0,
      `scale 1:1 shadow must render pixels, visible=${smokeVisible}`,
    );

    // Realistic scale > 1 gives the shadow a positive edge band; the disabled
    // top direction then draws a cut-out triangle whose left diagonal edge
    // crosses row y=120 near x=118 over a transparent gradient area.
    const scale = { x: 1.2, y: 1.2 };
    domShadow.rescale(scale, { ...PROJECTOR_SIZE }, settings);
    const firstData = new Uint8ClampedArray(
      domShadow.ctx.getImageData(0, 0, 512, 512).data,
    );
    const firstVisible = countNonZeroAlpha(firstData);
    assert(
      firstVisible > 1000,
      `ProjectorShadow output must contain pixels, visible=${firstVisible}`,
    );

    const row = readRowAlpha(domShadow.ctx, 120, 512);
    const baseAlpha = row[104];
    const transitionCount = countTransitionPixels(
      row,
      104,
      134,
      baseAlpha + 25,
      248,
    );
    assert(
      transitionCount >= 2,
      'disabled-direction cut-out edge must be softly blurred ' +
        `(>=2 intermediate alpha pixels near x=118 on row 120): ` +
        `base=${baseAlpha}, transitionPixels=${transitionCount}, ` +
        `row x=104..134=[${summarizeRow(row, 104, 134)}]`,
    );
    const cutoutInsideAlpha = row[200];
    assert(
      cutoutInsideAlpha >= 250,
      `cut-out interior on row 120 should be opaque, got alpha ${cutoutInsideAlpha}`,
    );
    assertEqual(
      domShadow.elem.style.filter,
      '',
      'rescaled inline style.filter stays empty',
    );
    assertEqual(
      readInlineWebkitFilter(domShadow.elem),
      '',
      'rescaled inline webkitFilter stays empty',
    );
    assertNoActiveCtxFilter(domShadow.ctx, 'rescaled DOM shadow');

    // Cache hit: identical arguments return early, no clearRect, same pixels.
    const clearCountBeforeHit = clearSpy ? clearSpy.count : null;
    domShadow.rescale({ ...scale }, { ...PROJECTOR_SIZE }, { ...settings });
    const hitData = domShadow.ctx.getImageData(0, 0, 512, 512).data;
    assert(
      sameBytes(firstData, hitData),
      'cache-hit rescale must leave output pixel-identical',
    );
    if (clearSpy) {
      assertEqual(
        clearSpy.count,
        clearCountBeforeHit,
        'cache-hit rescale must not redraw (clearRect not called)',
      );
    }
    assertEqual(
      domShadow.elem.style.filter,
      '',
      'cache-hit rescale keeps style.filter empty',
    );
    assertNoActiveCtxFilter(domShadow.ctx, 'cache-hit DOM shadow');

    // Changed direction -> new cache key, re-renders with different pixels.
    const changedSettings = {
      ...settings,
      directionTopEnabled: true,
      directionBottomEnabled: false,
    };
    domShadow.rescale(scale, { ...PROJECTOR_SIZE }, changedSettings);
    const changedData = domShadow.ctx.getImageData(0, 0, 512, 512).data;
    const changedCount = countDifferentPixels(firstData, changedData);
    assert(
      changedCount > 1000,
      `changed direction must re-render different pixels, changed=${changedCount}`,
    );
    assert(
      countNonZeroAlpha(changedData) > 1000,
      'changed-direction render must contain pixels',
    );
    assertEqual(
      domShadow.elem.style.filter,
      '',
      'changed-direction rescale keeps style.filter empty',
    );
    assertNoActiveCtxFilter(domShadow.ctx, 'changed-direction DOM shadow');

    // All directions enabled: cut-out path skipped, gradients still render.
    const allEnabledSettings = {
      ...settings,
      directionTopEnabled: true,
      directionBottomEnabled: true,
    };
    domShadow.rescale(scale, { ...PROJECTOR_SIZE }, allEnabledSettings);
    const allEnabledData = domShadow.ctx.getImageData(0, 0, 512, 512).data;
    assert(
      countNonZeroAlpha(allEnabledData) > 1000,
      'all-directions-enabled render must contain gradient pixels',
    );
    assert(
      countDifferentPixels(changedData, allEnabledData) > 1000,
      're-enabling Bottom must re-render and remove its cut-out',
    );
    assertNoActiveCtxFilter(
      domShadow.ctx,
      'all-directions-enabled DOM shadow',
    );

    // Offscreen constructor (WebGL texture source path). On Safari
    // SafeOffscreenCanvas returns a DOM canvas; other browsers use OffscreenCanvas.
    const offscreenShadow = new ProjectorShadow(true);
    const offscreenIsDom = offscreenShadow.elem instanceof HTMLCanvasElement;
    offscreenShadow.rescale({ ...scale }, { ...PROJECTOR_SIZE }, settings);
    assertEqual(
      offscreenShadow.elem.width,
      512,
      'offscreen shadow canvas width is 512',
    );
    assertEqual(
      offscreenShadow.elem.height,
      512,
      'offscreen shadow canvas height is 512',
    );
    const offscreenVisible = countNonZeroAlpha(
      offscreenShadow.ctx.getImageData(0, 0, 512, 512).data,
    );
    assert(
      offscreenVisible > 1000,
      `offscreen ProjectorShadow must render pixels, visible=${offscreenVisible}`,
    );
    if (offscreenShadow.elem.style) {
      assertEqual(
        offscreenShadow.elem.style.filter,
        '',
        'offscreen-path DOM canvas inline style.filter stays empty',
      );
      assertEqual(
        readInlineWebkitFilter(offscreenShadow.elem),
        '',
        'offscreen-path DOM canvas inline webkitFilter stays empty',
      );
    }
    assertNoActiveCtxFilter(
      offscreenShadow.ctx,
      'offscreen ProjectorShadow',
    );

    return (
      `scale 1:1 smoke visible=${smokeVisible}; scale 1.2 visible=${firstVisible}; ` +
      `row120 base(104)=${baseAlpha} transitionPixels(104..134)=${transitionCount} ` +
      `inside(200)=${cutoutInsideAlpha}; profile x=108..128=[${summarizeRow(row, 108, 128)}]; ` +
      `cache hit pixel-identical, clearRect calls=${clearSpy ? `${clearSpy.count} (spy active)` : 'spy unavailable'}; ` +
      `changed-direction diff=${changedCount}px; offscreen path=${offscreenIsDom ? 'DOM canvas (Safari SafeOffscreenCanvas)' : 'OffscreenCanvas'}, visible=${offscreenVisible}; ` +
      'inline style.filter/webkitFilter empty and ctx.filter clean throughout.'
    );
  } finally {
    if (clearSpy) clearSpy.restore();
  }
}

async function checkProjectorShadowThemeInvert() {
  const ProjectorShadow = await loadProjectorShadow();
  const host = document.getElementById('shadow-theme-host');
  assert(host, '#shadow-theme-host fixture element is missing');
  const shadow = new ProjectorShadow(false);
  shadow.elem.classList.add('ambientlight__shadow');
  host.removeAttribute('dark');
  host.appendChild(shadow.elem);

  try {
    shadow.rescale(
      { x: 1.2, y: 1.2 },
      { ...PROJECTOR_SIZE },
      { ...BASE_SHADOW_SETTINGS },
    );

    assertEqual(
      shadow.elem.style.filter,
      '',
      'shadow inline style.filter must stay empty after rescale',
    );
    assertEqual(
      shadow.elem.style.getPropertyValue('filter'),
      '',
      'shadow inline filter property must stay empty after rescale',
    );
    assertEqual(
      readInlineWebkitFilter(shadow.elem),
      '',
      'shadow inline webkitFilter must stay empty after rescale',
    );
    assert(
      !String(shadow.ctx.filter).includes('blur'),
      `shadow ctx.filter must not be left as blur, got "${shadow.ctx.filter}"`,
    );

    // Light theme: local rule #shadow-theme-host:not([dark]) .ambientlight__shadow
    // mirrors content.scss's `&:not([dark]) .ambientlight__shadow { filter: invert(1); }`.
    const lightComputed = readComputedFilter(shadow.elem);
    assert(
      lightComputed.includes('invert'),
      `light-theme computed filter should include invert, got "${lightComputed}"`,
    );

    // Dark theme: rule no longer applies and inline style still must not fill in.
    host.setAttribute('dark', '');
    const darkComputed = readComputedFilter(shadow.elem);
    assert(
      !darkComputed.includes('invert'),
      `dark-theme computed filter must not include invert, got "${darkComputed}"`,
    );
    assertEqual(
      shadow.elem.style.filter,
      '',
      'shadow inline style.filter stays empty across theme toggle',
    );
    assertEqual(
      readInlineWebkitFilter(shadow.elem),
      '',
      'shadow inline webkitFilter stays empty across theme toggle',
    );

    return (
      `light theme computed filter="${lightComputed}" with inline style.filter/webkitFilter empty; ` +
      `dark theme computed filter="${darkComputed}" and inline styles still empty.`
    );
  } finally {
    shadow.elem.remove();
    host.removeAttribute('dark');
  }
}

// ---------------------------------------------------------------------------
// h. Timing
// ---------------------------------------------------------------------------

async function checkTiming() {
  const perf = globalThis.performance;
  assert(
    perf && typeof perf.now === 'function',
    'performance.now() must be available for timing checks',
  );
  const LIMIT_MS = 2000;

  // Forced-fallback OffscreenBlurFilter at the shadow canvas resolution.
  const canvas = createCanvas(512, 512);
  const ctx = get2d(canvas);
  const filter = new OffscreenBlurFilter(canvas, ctx, { forceFallback: true });
  const blurStart = perf.now();
  filter.drawWithBlur(1.5, (c) => {
    c.fillStyle = '#000';
    c.fillRect(64, 64, 384, 384);
  });
  const blurMs = perf.now() - blurStart;
  assert(
    Number.isFinite(blurMs) && blurMs >= 0,
    `blur timing must be finite, got ${blurMs}`,
  );
  assert(
    blurMs < LIMIT_MS,
    `forced-fallback 512x512 blur too slow: ${blurMs.toFixed(2)} ms (limit ${LIMIT_MS} ms)`,
  );
  assert(
    readPixel(ctx, 256, 256).a > 0,
    'timed forced-fallback blur must produce output',
  );
  assertEqual(
    canvas.style.filter,
    '',
    'timed forced-fallback blur leaves inline style.filter empty',
  );

  // Uncached ProjectorShadow rescale with a disabled direction (one-off cost).
  const ProjectorShadow = await loadProjectorShadow();
  const shadow = new ProjectorShadow(false);
  const shadowStart = perf.now();
  shadow.rescale(
    { x: 1.2, y: 1.2 },
    { ...PROJECTOR_SIZE },
    { ...BASE_SHADOW_SETTINGS },
  );
  const shadowMs = perf.now() - shadowStart;
  assert(
    Number.isFinite(shadowMs) && shadowMs >= 0,
    `ProjectorShadow timing must be finite, got ${shadowMs}`,
  );
  assert(
    shadowMs < LIMIT_MS,
    `ProjectorShadow rescale too slow: ${shadowMs.toFixed(2)} ms (limit ${LIMIT_MS} ms)`,
  );

  const cacheStart = perf.now();
  shadow.rescale(
    { x: 1.2, y: 1.2 },
    { ...PROJECTOR_SIZE },
    { ...BASE_SHADOW_SETTINGS },
  );
  const cacheMs = perf.now() - cacheStart;

  return (
    `forced-fallback OffscreenBlurFilter 512x512 (sigma 1.5): ${blurMs.toFixed(2)} ms | ` +
    `ProjectorShadow rescale 512x512 (cache miss, Top disabled): ${shadowMs.toFixed(2)} ms | ` +
    `cache-hit rescale: ${cacheMs.toFixed(3)} ms (limit ${LIMIT_MS} ms each).`
  );
}

// ---------------------------------------------------------------------------
// Run all checks sequentially and always publish a final summary.
// ---------------------------------------------------------------------------

async function main() {
  await runCheck('1. Environment & native canvas-filter detection', checkEnvironment);
  await runCheck(
    '2. CompositedCanvasFilter forced fallback',
    checkCompositedForcedFallback,
  );
  await runCheck(
    '3. CompositedCanvasFilter forced fallback: no redundant DOM writes',
    checkCompositedNoRedundantWrites,
  );
  await runCheck(
    '4. CompositedCanvasFilter auto mode',
    checkCompositedAutoMode,
  );
  await runCheck(
    '5. CompositedCanvasFilter auto mode: filter survives canvas resize',
    checkCompositedResizeReappliesFilter,
  );
  await runCheck(
    '6. OffscreenBlurFilter forced fallback: soft alpha mask',
    checkOffscreenForcedFallback,
  );
  await runCheck(
    '7. OffscreenBlurFilter forced fallback: zero/invalid blur, guards, errors',
    checkOffscreenFallbackEdgeCases,
  );
  await runCheck('8. OffscreenBlurFilter auto mode', checkOffscreenAutoMode);
  await runCheck(
    '9. ProjectorShadow rescale lifecycle (DOM + offscreen paths)',
    checkProjectorShadowLifecycle,
  );
  await runCheck(
    '10. ProjectorShadow theme invert preservation',
    checkProjectorShadowThemeInvert,
  );
  await runCheck('11. Timing', checkTiming);
}

main()
  .catch((error) => {
    const result = {
      name: 'Harness internal error',
      status: 'FAIL',
      details: error && error.message ? error.message : String(error),
    };
    results.push(result);
    renderRow(result);
    console.error('[canvas-filter harness] internal error', error);
  })
  .finally(finish);
