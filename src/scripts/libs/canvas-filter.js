// Browser-only canvas filter compatibility layer.
// Native CanvasRenderingContext2D.filter is used only when a real render probe
// proves it darkens pixels; otherwise callers get a CSS or offscreen fallback.
import {
  formatBlurFilter,
  getCssBlurFilter,
  gaussianBlurAlpha,
  resolveCssHeight,
} from './canvas-filter-core.js';

let nativeCanvasFilterSupport;

function probeNativeCanvasFilter() {
  if (typeof document === 'undefined') return false;
  const sourceCanvas = document.createElement('canvas');
  const targetCanvas = document.createElement('canvas');
  sourceCanvas.width = 1;
  sourceCanvas.height = 1;
  targetCanvas.width = 1;
  targetCanvas.height = 1;
  const sourceCtx = sourceCanvas.getContext('2d');
  const targetCtx = targetCanvas.getContext('2d');
  if (!sourceCtx || !targetCtx) return false;
  sourceCtx.fillStyle = '#ffffff';
  sourceCtx.fillRect(0, 0, 1, 1);
  targetCtx.filter = 'brightness(0%)';
  targetCtx.drawImage(sourceCanvas, 0, 0);
  const pixel = targetCtx.getImageData(0, 0, 1, 1).data;
  return pixel[3] > 0 && pixel[0] < 128 && pixel[1] < 128 && pixel[2] < 128;
}

export function supportsNativeCanvasFilter() {
  if (nativeCanvasFilterSupport === undefined) {
    try {
      nativeCanvasFilterSupport = probeNativeCanvasFilter();
    } catch {
      nativeCanvasFilterSupport = false;
    }
  }
  return nativeCanvasFilterSupport;
}

export class CompositedCanvasFilter {
  constructor(canvas, ctx, { forceFallback = false, getCssHeight } = {}) {
    this.canvas = canvas;
    this.ctx = ctx;
    this.getCssHeight = getCssHeight;
    this._mode =
      !forceFallback && supportsNativeCanvasFilter() ? 'native' : 'fallback';
    this._lastAppliedKey = null;
  }

  get mode() {
    return this._mode;
  }

  setBlur(blurPx) {
    if (this._mode === 'native') {
      this._setNativeBlur(blurPx);
    } else {
      this._setFallbackBlur(blurPx);
    }
  }

  _setNativeBlur(blurPx) {
    const filter = formatBlurFilter(blurPx);
    // Clearing inline CSS is idempotent, so skip redundant style writes once
    // the same native filter has already been applied.
    const key = `native:${filter}`;
    if (key !== this._lastAppliedKey) {
      this._lastAppliedKey = key;
      const style = this.canvas?.style;
      if (style) {
        style.filter = '';
        style.webkitFilter = '';
      }
    }
    // Always re-apply ctx.filter: resizing a canvas (canvas.width/height
    // assignment, even to the same value) resets the 2D context state,
    // including ctx.filter. ProjectorWebGL.rescale() resizes blurCanvas and
    // then calls setBlur() with an unchanged blur value, so caching this
    // write would leave blur disabled after a resize. The write is cheap and
    // only happens on rescale.
    if (this.ctx) {
      this.ctx.filter = filter;
    }
  }

  _setFallbackBlur(blurPx) {
    let cssFilter = '';
    if (Number.isFinite(blurPx) && blurPx > 0) {
      const cssHeight =
        this.getCssHeight?.() ??
        resolveCssHeight(
          this.canvas?.offsetHeight,
          undefined,
          this.canvas?.height,
        );
      cssFilter = getCssBlurFilter(blurPx, this.canvas?.height, cssHeight);
    }
    const key = `fallback:${cssFilter}`;
    if (key === this._lastAppliedKey) return;
    this._lastAppliedKey = key;
    const style = this.canvas?.style;
    if (style) {
      style.filter = cssFilter;
      style.webkitFilter = cssFilter;
    }
  }

  clear() {
    this._lastAppliedKey = null;
    const style = this.canvas?.style;
    if (style) {
      style.filter = '';
      style.webkitFilter = '';
    }
    if (this._mode === 'native' && this.ctx) {
      this.ctx.filter = 'none';
    }
  }
}

export class OffscreenBlurFilter {
  constructor(canvas, ctx, { forceFallback = false } = {}) {
    this.canvas = canvas;
    this.ctx = ctx;
    this._mode =
      !forceFallback && supportsNativeCanvasFilter() ? 'native' : 'fallback';
    this._scratchCanvas = null;
    this._scratchCtx = null;
    this._alphaBuffer = null;
    this._gaussianBuffers = null;
  }

  get mode() {
    return this._mode;
  }

  drawWithBlur(blurPx, drawFn) {
    const filter = formatBlurFilter(blurPx);
    if (filter === 'none') {
      drawFn(this.ctx);
      return;
    }
    if (this._mode === 'native') {
      const previousFilter = this.ctx.filter;
      this.ctx.filter = filter;
      try {
        drawFn(this.ctx);
      } finally {
        this.ctx.filter =
          previousFilter === undefined ? 'none' : previousFilter;
      }
      return;
    }
    this._drawFallback(blurPx, drawFn);
  }

  _ensureScratch(width, height) {
    if (!this._scratchCanvas) {
      if (typeof document === 'undefined') {
        throw new Error('Offscreen canvas blur requires a document');
      }
      this._scratchCanvas = document.createElement('canvas');
    }
    if (this._scratchCanvas.width !== width) {
      this._scratchCanvas.width = width;
    }
    if (this._scratchCanvas.height !== height) {
      this._scratchCanvas.height = height;
    }
    if (!this._scratchCtx) {
      try {
        this._scratchCtx = this._scratchCanvas.getContext('2d', {
          willReadFrequently: true,
        });
      } catch {
        this._scratchCtx = null;
      }
      if (!this._scratchCtx) {
        this._scratchCtx = this._scratchCanvas.getContext('2d');
      }
      if (!this._scratchCtx) {
        throw new Error('Offscreen scratch canvas 2D context is unavailable');
      }
    }
    return this._scratchCtx;
  }

  _drawFallback(blurPx, drawFn) {
    const width = this.canvas?.width;
    const height = this.canvas?.height;
    if (
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width < 1 ||
      height < 1
    ) {
      return;
    }
    const w = Math.floor(width);
    const h = Math.floor(height);
    if (w < 1 || h < 1) return;

    const scratchCtx = this._ensureScratch(w, h);
    scratchCtx.clearRect(0, 0, w, h);
    scratchCtx.save();
    try {
      drawFn(scratchCtx);
    } finally {
      scratchCtx.restore();
    }

    const imageData = scratchCtx.getImageData(0, 0, w, h);
    const pixels = imageData.data;
    const length = w * h;
    if (!this._alphaBuffer || this._alphaBuffer.length !== length) {
      this._alphaBuffer = new Uint8ClampedArray(length);
    }
    for (let i = 0, p = 3; i < length; i++, p += 4) {
      this._alphaBuffer[i] = pixels[p];
    }
    if (!this._gaussianBuffers) {
      this._gaussianBuffers = {};
    }
    const blurredAlpha = gaussianBlurAlpha(
      this._alphaBuffer,
      w,
      h,
      blurPx,
      this._gaussianBuffers,
    );
    for (let i = 0, p = 0; i < length; i++, p += 4) {
      pixels[p] = 0;
      pixels[p + 1] = 0;
      pixels[p + 2] = 0;
      pixels[p + 3] = blurredAlpha[i];
    }
    scratchCtx.putImageData(imageData, 0, 0);
    this.ctx.drawImage(this._scratchCanvas, 0, 0);
  }
}
