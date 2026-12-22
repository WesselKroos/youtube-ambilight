import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  formatBlurFilter,
  gaussianBlurAlpha,
  getCssBlurFilter,
  resolveCssHeight,
} from '../../src/scripts/libs/canvas-filter-core.js';

function impulsePlane(width, height, x, y, value = 255) {
  const alpha = new Uint8ClampedArray(width * height);
  alpha[y * width + x] = value;
  return alpha;
}

function sum(values) {
  let total = 0;
  for (let i = 0; i < values.length; i++) total += values[i];
  return total;
}

test('formatBlurFilter returns none for zero, negative and non-finite values', () => {
  const invalidValues = [
    0,
    -0,
    -1,
    -0.5,
    NaN,
    Infinity,
    -Infinity,
    '5',
    null,
    undefined,
    {},
  ];
  for (const value of invalidValues) {
    assert.equal(
      formatBlurFilter(value),
      'none',
      `expected none for ${String(value)}`,
    );
  }
});

test('formatBlurFilter formats decimals without trailing zeros', () => {
  assert.equal(formatBlurFilter(1), 'blur(1px)');
  assert.equal(formatBlurFilter(1.0), 'blur(1px)');
  assert.equal(formatBlurFilter(2.5), 'blur(2.5px)');
  assert.equal(formatBlurFilter(0.5), 'blur(0.5px)');
  assert.equal(formatBlurFilter(12.345), 'blur(12.345px)');
  assert.equal(formatBlurFilter(100.25), 'blur(100.25px)');
});

test('formatBlurFilter avoids scientific notation and trailing zeros for tiny values', () => {
  assert.equal(formatBlurFilter(0.0001), 'blur(0.0001px)');
  assert.equal(formatBlurFilter(0.000001), 'blur(0.000001px)');
  assert.equal(formatBlurFilter(1e-7), 'blur(0.0000001px)');
  assert.equal(formatBlurFilter(1.25e-7), 'blur(0.000000125px)');
  assert.equal(formatBlurFilter(9e-7), 'blur(0.0000009px)');
  for (const value of [1e-7, 1e-20, Number.MIN_VALUE]) {
    const result = formatBlurFilter(value);
    assert.match(result, /^blur\(0\.\d*[1-9]\d*px\)$/);
    assert.ok(!/[eE]/.test(result));
  }
});

test('formatBlurFilter avoids scientific notation for huge values', () => {
  assert.equal(formatBlurFilter(1e21), 'blur(1000000000000000000000px)');
  assert.equal(formatBlurFilter(1e22), 'blur(10000000000000000000000px)');
  for (const value of [1e21, 1e23, 1e100, Number.MAX_VALUE]) {
    const result = formatBlurFilter(value);
    assert.match(result, /^blur\(\d+px\)$/);
    assert.ok(!/[eE]/.test(result));
  }
});

test('resolveCssHeight picks the first valid height in priority order', () => {
  assert.equal(resolveCssHeight(400, '720px', 512), 400);
  assert.equal(resolveCssHeight(400, 720, 512), 400);
  assert.equal(resolveCssHeight(0, '720px', 512), 720);
  assert.equal(resolveCssHeight(undefined, '720px', 512), 720);
  assert.equal(resolveCssHeight(NaN, ' 360.5px ', 512), 360.5);
  assert.equal(resolveCssHeight(undefined, 720, 512), 720);
  assert.equal(resolveCssHeight(undefined, '720', 512), 720);
  assert.equal(resolveCssHeight(undefined, undefined, 512), 512);
  assert.equal(resolveCssHeight(null, null, 300), 300);
  assert.equal(resolveCssHeight(undefined, undefined, undefined), 1);
  assert.equal(resolveCssHeight(0.25, undefined, 300), 0.25);
});

test('resolveCssHeight skips invalid, non-positive and non-numeric values', () => {
  assert.equal(resolveCssHeight(-10, 0, 512), 512);
  assert.equal(resolveCssHeight(Infinity, '-5px', 512), 512);
  assert.equal(resolveCssHeight('400px', 'auto', 512), 512);
  assert.equal(resolveCssHeight(undefined, '0px', 0), 1);
  assert.equal(resolveCssHeight(NaN, NaN, NaN), 1);
  assert.equal(resolveCssHeight(undefined, {}, []), 1);
  assert.equal(resolveCssHeight(undefined, true, 400), 400);
  assert.equal(resolveCssHeight(undefined, 'Infinity', 512), 512);
  assert.equal(resolveCssHeight(undefined, '-5px', -1), 1);
  assert.equal(resolveCssHeight(undefined, undefined, Infinity), 1);
});

test('getCssBlurFilter returns an empty string for zero, negative and non-finite blur', () => {
  for (const value of [0, -0, -2, NaN, Infinity, -Infinity, '2', null]) {
    assert.equal(
      getCssBlurFilter(value, 512, 720),
      '',
      `expected empty for ${String(value)}`,
    );
  }
});

test('getCssBlurFilter converts canvas pixels to CSS pixels', () => {
  assert.equal(getCssBlurFilter(2.5, 720, 720), 'blur(2.5px)');
  assert.equal(getCssBlurFilter(1.5, 512, 512), 'blur(1.5px)');
  assert.equal(getCssBlurFilter(2, 512, 720), 'blur(2.8125px)');
  assert.equal(getCssBlurFilter(2, 1024, 512), 'blur(1px)');
  assert.equal(getCssBlurFilter(10, 512, 1024), 'blur(20px)');
  assert.equal(getCssBlurFilter(3, 512, 256), 'blur(1.5px)');
  assert.equal(getCssBlurFilter(1, 300, 450), 'blur(1.5px)');
  // Follows the exact `blurPx * cssHeight / max(1, bitmapHeight)` operation order.
  assert.equal(getCssBlurFilter(10.1, 777, 528), 'blur(6.863320463320464px)');
});

test('getCssBlurFilter enforces a 0.5px floor for any nonzero blur', () => {
  assert.equal(getCssBlurFilter(0.01, 512, 720), 'blur(0.5px)');
  assert.equal(getCssBlurFilter(0.001, 512, 512), 'blur(0.5px)');
  assert.equal(getCssBlurFilter(0.4, 512, 512), 'blur(0.5px)');
  assert.equal(getCssBlurFilter(0.5, 512, 512), 'blur(0.5px)');
  assert.equal(getCssBlurFilter(0.6, 512, 512), 'blur(0.6px)');
  assert.equal(getCssBlurFilter(1, 2048, 360), 'blur(0.5px)');
  assert.equal(getCssBlurFilter(0.05, 1000, 100), 'blur(0.5px)');
  assert.equal(getCssBlurFilter(0.1, 2048, 512), 'blur(0.5px)');
});

test('getCssBlurFilter falls back for invalid cssHeight and bitmapHeight', () => {
  // Invalid cssHeight falls back to the normalized bitmapHeight (result = blurPx).
  for (const cssHeight of [undefined, null, 0, -10, NaN, Infinity, '720px']) {
    assert.equal(
      getCssBlurFilter(2.5, 720, cssHeight),
      'blur(2.5px)',
      `cssHeight: ${String(cssHeight)}`,
    );
  }
  // Invalid bitmapHeight is treated as 1; invalid cssHeight then also becomes 1.
  for (const bitmapHeight of [undefined, null, 0, -10, NaN, Infinity]) {
    assert.equal(
      getCssBlurFilter(2.5, bitmapHeight, undefined),
      'blur(2.5px)',
      `bitmapHeight: ${String(bitmapHeight)}`,
    );
    assert.equal(
      getCssBlurFilter(2.5, bitmapHeight, 720),
      'blur(1800px)',
      `bitmapHeight with cssHeight: ${String(bitmapHeight)}`,
    );
  }
  // Fractional bitmap heights are clamped to at least 1.
  assert.equal(getCssBlurFilter(2, 0.5, 1), 'blur(2px)');
  assert.equal(getCssBlurFilter(2, 0.5, 2), 'blur(4px)');
  // Extreme scale that would overflow the multiplication stays finite.
  assert.equal(getCssBlurFilter(2.5, 1e308, 1e308), 'blur(2.5px)');
});

test('getCssBlurFilter never emits scientific notation', () => {
  assert.equal(
    getCssBlurFilter(1e21, 1, 1),
    'blur(1000000000000000000000px)',
  );
  const huge = getCssBlurFilter(1e100, 512, 1024);
  assert.match(huge, /^blur\(\d+px\)$/);
  assert.ok(!/[eE]/.test(huge));
  assert.ok(!huge.includes('Infinity'));
  assert.ok(!huge.includes('NaN'));
});

test('gaussianBlurAlpha returns an empty array for invalid dimensions', () => {
  const alpha = new Uint8ClampedArray(16);
  const invalidDimensions = [
    [0, 4],
    [4, 0],
    [-4, 4],
    [4, -4],
    [2.5, 4],
    [4, 1.5],
    [NaN, 4],
    [4, Infinity],
    ['4', 4],
  ];
  for (const [width, height] of invalidDimensions) {
    const result = gaussianBlurAlpha(alpha, width, height, 1.5);
    assert.ok(result instanceof Uint8ClampedArray);
    assert.equal(result.length, 0, `${String(width)}x${String(height)}`);
  }
  const buffers = {
    temp: new Float32Array(16),
    output: new Uint8ClampedArray(4),
  };
  const originalOutput = buffers.output;
  const result = gaussianBlurAlpha(alpha, 0, 4, 1.5, buffers);
  assert.equal(result.length, 0);
  assert.equal(buffers.output, originalOutput);
  assert.equal(buffers.output.length, 4);
});

test('gaussianBlurAlpha returns an unmodified copy for zero or invalid sigma', () => {
  const alpha = Uint8ClampedArray.from([0, 10, 20, 255, 128, 64, 32, 1, 2]);
  const original = Uint8ClampedArray.from(alpha);
  for (const sigma of [0, -0, -1, NaN, Infinity, -Infinity]) {
    const result = gaussianBlurAlpha(alpha, 3, 3, sigma);
    assert.ok(result instanceof Uint8ClampedArray);
    assert.notEqual(result, alpha);
    assert.deepEqual(result, original);
  }
  assert.deepEqual(alpha, original);
});

test('gaussianBlurAlpha reuses provided output buffer for zero sigma', () => {
  const buffers = {
    temp: new Float32Array(4),
    output: new Uint8ClampedArray(4),
  };
  const alpha = Uint8ClampedArray.from([1, 2, 3, 4]);
  const result = gaussianBlurAlpha(alpha, 2, 2, 0, buffers);
  assert.equal(result, buffers.output);
  assert.notEqual(result, alpha);
  assert.deepEqual(result, alpha);
});

test('gaussianBlurAlpha spreads an impulse symmetrically and decays monotonically', () => {
  const width = 41;
  const height = 41;
  const center = 20;
  const alpha = impulsePlane(width, height, center, center, 255);
  const blurred = gaussianBlurAlpha(alpha, width, height, 1.5);

  assert.equal(alpha[center * width + center], 255);
  for (let i = 1; i <= 12; i++) {
    const right = blurred[center * width + center + i];
    const left = blurred[center * width + center - i];
    const down = blurred[(center + i) * width + center];
    const up = blurred[(center - i) * width + center];
    assert.equal(right, left, `horizontal symmetry at ${i}`);
    assert.equal(down, up, `vertical symmetry at ${i}`);
    assert.ok(
      right <= blurred[center * width + center + i - 1],
      `horizontal monotonic decay at ${i}`,
    );
    assert.ok(
      down <= blurred[(center + i - 1) * width + center],
      `vertical monotonic decay at ${i}`,
    );
  }
  for (let dy = -8; dy <= 8; dy++) {
    for (let dx = -8; dx <= 8; dx++) {
      const value = blurred[(center + dy) * width + center + dx];
      assert.equal(value, blurred[(center - dy) * width + center + dx]);
      assert.equal(value, blurred[(center + dy) * width + center - dx]);
      assert.equal(value, blurred[(center + dx) * width + center + dy]);
    }
  }
  assert.ok(blurred[center * width + center] > 0);
  // sigma 1.5 -> radius ceil(4.5) = 5; outside the kernel support is zero.
  assert.equal(blurred[center * width + center + 6], 0);
});

test('gaussianBlurAlpha preserves a constant field away from zero-padded edges', () => {
  const width = 48;
  const height = 48;
  for (const sigma of [0.5, 1.5, 4]) {
    const alpha = new Uint8ClampedArray(width * height).fill(180);
    const blurred = gaussianBlurAlpha(alpha, width, height, sigma);
    const margin = Math.ceil(sigma * 3) + 1;
    for (let y = margin; y < height - margin; y++) {
      for (let x = margin; x < width - margin; x++) {
        const value = blurred[y * width + x];
        assert.ok(
          Math.abs(value - 180) <= 1,
          `sigma ${sigma} at (${x},${y}) = ${value}`,
        );
      }
    }
    assert.ok(blurred[0] < 180, `edge darkens for sigma ${sigma}`);
  }
});

test('gaussianBlurAlpha conserves alpha mass for an interior impulse', () => {
  const width = 64;
  const height = 64;
  const alpha = impulsePlane(width, height, 32, 32, 255);
  // Tolerance allows for 8-bit rounding of low-intensity Gaussian tails.
  const expectations = [
    [0.5, 0.02],
    [1, 0.04],
    [1.5, 0.05],
    [2, 0.1],
    [3, 0.1],
  ];
  for (const [sigma, tolerance] of expectations) {
    const blurred = gaussianBlurAlpha(alpha, width, height, sigma);
    const mass = sum(blurred);
    assert.ok(
      Math.abs(mass - 255) <= 255 * tolerance,
      `sigma ${sigma}: mass ${mass} (expected ~255)`,
    );
  }
});

test('gaussianBlurAlpha matches a normalized Gaussian kernel for several sigmas', () => {
  const width = 65;
  const height = 65;
  const center = 32;
  const alpha = impulsePlane(width, height, center, center, 255);
  for (const sigma of [0.5, 1, 1.5, 3]) {
    const radius = Math.max(1, Math.ceil(sigma * 3));
    let weightSum = 0;
    const weights = [];
    for (let offset = -radius; offset <= radius; offset++) {
      const weight = Math.exp(-(offset * offset) / (2 * sigma * sigma));
      weights.push(weight);
      weightSum += weight;
    }
    const centerWeight = weights[radius] / weightSum;
    const expectedCenter = 255 * centerWeight * centerWeight;
    const blurred = gaussianBlurAlpha(alpha, width, height, sigma);
    const actualCenter = blurred[center * width + center];
    assert.ok(
      Math.abs(actualCenter - expectedCenter) <= 1,
      `sigma ${sigma}: center ${actualCenter} vs ${expectedCenter}`,
    );
    assert.equal(
      blurred[center * width + center + radius + 1],
      0,
      `sigma ${sigma}: outside kernel support`,
    );
  }
});

test('gaussianBlurAlpha zero-pads outside edges', () => {
  const width = 32;
  const height = 32;
  const interiorBlur = gaussianBlurAlpha(
    impulsePlane(width, height, 16, 16, 255),
    width,
    height,
    2,
  );
  const edgeBlur = gaussianBlurAlpha(
    impulsePlane(width, height, 0, 16, 255),
    width,
    height,
    2,
  );
  const cornerBlur = gaussianBlurAlpha(
    impulsePlane(width, height, 0, 0, 255),
    width,
    height,
    2,
  );
  const interiorMass = sum(interiorBlur);
  const edgeMass = sum(edgeBlur);
  const cornerMass = sum(cornerBlur);

  assert.ok(Math.abs(interiorMass - 255) <= 255 * 0.1);
  assert.ok(edgeMass > 0 && edgeMass < interiorMass * 0.7);
  assert.ok(cornerMass > 0 && cornerMass < edgeMass * 0.7);
  for (let dy = 0; dy <= 8; dy++) {
    assert.equal(
      edgeBlur[(16 + dy) * width],
      edgeBlur[(16 - dy) * width],
      `edge symmetry at dy ${dy}`,
    );
  }
  assert.ok(edgeBlur[16 * width] > edgeBlur[16 * width + 1]);
});

test('gaussianBlurAlpha does not mutate its input', () => {
  const alpha = Uint8ClampedArray.from({ length: 25 }, (_, i) => i * 10);
  const original = Uint8ClampedArray.from(alpha);
  const blurred = gaussianBlurAlpha(alpha, 5, 5, 1.2);
  assert.notEqual(blurred, alpha);
  assert.deepEqual(alpha, original);
});

test('gaussianBlurAlpha reuses buffers and resizes them when dimensions change', () => {
  const buffers = {};
  const alpha8 = impulsePlane(8, 8, 4, 4, 255);
  const first = gaussianBlurAlpha(alpha8, 8, 8, 1.5, buffers);
  assert.equal(first, buffers.output);
  assert.ok(buffers.temp instanceof Float32Array);
  assert.equal(buffers.output.length, 64);
  assert.equal(buffers.temp.length, 64);

  const firstOutput = buffers.output;
  const firstTemp = buffers.temp;
  const second = gaussianBlurAlpha(alpha8, 8, 8, 1.5, buffers);
  assert.equal(second, firstOutput);
  assert.equal(buffers.output, firstOutput);
  assert.equal(buffers.temp, firstTemp);
  assert.deepEqual(second, first);

  const alpha10 = impulsePlane(10, 10, 5, 5, 255);
  const resized = gaussianBlurAlpha(alpha10, 10, 10, 1.5, buffers);
  assert.equal(resized, buffers.output);
  assert.notEqual(resized, firstOutput);
  assert.equal(resized.length, 100);
  assert.equal(buffers.output.length, 100);
  assert.equal(buffers.temp.length, 100);
  assert.notEqual(buffers.temp, firstTemp);

  const resizedOutput = buffers.output;
  const resizedTemp = buffers.temp;
  const again = gaussianBlurAlpha(alpha10, 10, 10, 1.5, buffers);
  assert.equal(again, resizedOutput);
  assert.equal(buffers.temp, resizedTemp);
  assert.deepEqual(again, resized);
});

test('gaussianBlurAlpha replaces incompatible buffers', () => {
  const buffers = {
    temp: new Float32Array(3),
    output: new Uint8Array(4),
  };
  const alpha = new Uint8ClampedArray(4);
  alpha[0] = 255;
  const result = gaussianBlurAlpha(alpha, 2, 2, 1, buffers);
  assert.ok(result instanceof Uint8ClampedArray);
  assert.equal(result, buffers.output);
  assert.equal(result.length, 4);
  assert.ok(buffers.temp instanceof Float32Array);
  assert.equal(buffers.temp.length, 4);
});

test('gaussianBlurAlpha blurs 512x512 with sigma 1.5 quickly', () => {
  const width = 512;
  const height = 512;
  const alpha = impulsePlane(width, height, 256, 256, 255);
  const started = performance.now();
  const blurred = gaussianBlurAlpha(alpha, width, height, 1.5);
  const elapsed = performance.now() - started;
  assert.equal(blurred.length, width * height);
  assert.ok(blurred[256 * width + 256] > 0);
  assert.ok(elapsed < 1500, `512x512 blur took ${elapsed.toFixed(1)}ms`);
});
