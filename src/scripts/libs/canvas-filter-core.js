// Pure, DOM-free helpers shared by the canvas filter compatibility layer.
// This module must stay importable from Node (no browser or extension imports).

const CSS_DECIMAL_MIN = 1e-6;
const CSS_DECIMAL_MAX = 1e21;

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function toPositiveFinite(value) {
  return isFiniteNumber(value) && value > 0 ? value : undefined;
}

function parseCssDimension(value) {
  if (typeof value === 'number') return toPositiveFinite(value);
  if (typeof value !== 'string') return undefined;
  return toPositiveFinite(parseFloat(value));
}

// Formats a positive finite number as a plain CSS decimal without scientific
// notation or unnecessary trailing zeros.
function formatCssNumber(value) {
  if (value >= CSS_DECIMAL_MAX) {
    return BigInt(value).toString();
  }
  if (value >= CSS_DECIMAL_MIN) {
    return String(value);
  }
  const [mantissa, exponent] = value.toExponential().split('e');
  const digits = mantissa.replace('.', '');
  const zeros = -Number(exponent) - 1;
  return `0.${'0'.repeat(Math.max(0, zeros))}${digits}`;
}

function acquireOutputBuffer(buffers, length) {
  if (!buffers || typeof buffers !== 'object') {
    return new Uint8ClampedArray(length);
  }
  if (
    buffers.output instanceof Uint8ClampedArray &&
    buffers.output.length === length
  ) {
    return buffers.output;
  }
  const output = new Uint8ClampedArray(length);
  buffers.output = output;
  return output;
}

function acquireTempBuffer(buffers, length) {
  if (!buffers || typeof buffers !== 'object') {
    return new Float32Array(length);
  }
  if (buffers.temp instanceof Float32Array && buffers.temp.length === length) {
    return buffers.temp;
  }
  const temp = new Float32Array(length);
  buffers.temp = temp;
  return temp;
}

function copyAlpha(alpha, length, buffers) {
  const output = acquireOutputBuffer(buffers, length);
  const input = alpha ?? [];
  const inputLength = Math.min(length, input.length ?? 0);
  for (let i = 0; i < inputLength; i++) {
    output[i] = input[i] ?? 0;
  }
  for (let i = inputLength; i < length; i++) {
    output[i] = 0;
  }
  return output;
}

export function formatBlurFilter(blurPx) {
  if (!isFiniteNumber(blurPx) || blurPx <= 0) return 'none';
  return `blur(${formatCssNumber(blurPx)}px)`;
}

export function resolveCssHeight(offsetHeight, styleHeight, bitmapHeight) {
  return (
    toPositiveFinite(offsetHeight) ??
    parseCssDimension(styleHeight) ??
    toPositiveFinite(bitmapHeight) ??
    1
  );
}

export function getCssBlurFilter(blurPx, bitmapHeight, cssHeight) {
  if (!isFiniteNumber(blurPx) || blurPx <= 0) return '';
  const safeBitmapHeight =
    toPositiveFinite(bitmapHeight) !== undefined
      ? Math.max(1, bitmapHeight)
      : 1;
  const safeCssHeight = toPositiveFinite(cssHeight) ?? safeBitmapHeight;
  let cssBlurPx = (blurPx * safeCssHeight) / safeBitmapHeight;
  if (!Number.isFinite(cssBlurPx)) {
    // Avoid an overflow in the intermediate product for extreme inputs.
    cssBlurPx = blurPx * (safeCssHeight / safeBitmapHeight);
    if (!Number.isFinite(cssBlurPx)) cssBlurPx = blurPx;
  }
  const effectiveCssBlurPx = Math.max(0.5, cssBlurPx);
  return formatBlurFilter(effectiveCssBlurPx);
}

/**
 * Separable Gaussian blur of an alpha plane with zero padding outside edges.
 * Returns a new (or reused via `buffers`) Uint8ClampedArray. Input is not
 * mutated. Non-positive or non-finite `sigma` returns a copy. Invalid
 * dimensions (non-integer, zero, negative or non-finite) return an empty
 * array and leave `buffers` untouched.
 */
export function gaussianBlurAlpha(alpha, width, height, sigma, buffers) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return new Uint8ClampedArray(0);
  }

  const length = width * height;
  if (!isFiniteNumber(sigma) || sigma <= 0) {
    return copyAlpha(alpha, length, buffers);
  }

  const input = alpha ?? [];
  const output = acquireOutputBuffer(buffers, length);
  const temp = acquireTempBuffer(buffers, length);

  const radius = Math.max(1, Math.ceil(sigma * 3));
  const kernelLength = radius * 2 + 1;
  const kernel = new Float64Array(kernelLength);
  let kernelSum = 0;
  const denominator = 2 * sigma * sigma;
  for (let i = 0; i < kernelLength; i++) {
    const offset = i - radius;
    const weight = Math.exp(-(offset * offset) / denominator);
    kernel[i] = weight;
    kernelSum += weight;
  }
  for (let i = 0; i < kernelLength; i++) {
    kernel[i] /= kernelSum;
  }

  // Horizontal pass (source -> float temp), skipping zero-padded edges.
  temp.fill(0);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const value = input[rowOffset + x];
      if (!value) continue;
      const start = x - radius;
      const jStart = start < 0 ? -start : 0;
      const jEnd = Math.min(kernelLength, width - start);
      const base = rowOffset + start;
      for (let j = jStart; j < jEnd; j++) {
        temp[base + j] += value * kernel[j];
      }
    }
  }

  // Vertical pass (float temp -> clamped output).
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    const start = y - radius;
    const jStart = start < 0 ? -start : 0;
    const jEnd = Math.min(kernelLength, height - start);
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let j = jStart; j < jEnd; j++) {
        sum += temp[(start + j) * width + x] * kernel[j];
      }
      output[rowOffset + x] = sum;
    }
  }

  return output;
}
