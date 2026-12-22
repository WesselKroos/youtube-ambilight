import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  CompositedCanvasFilter,
  supportsNativeCanvasFilter,
} from '../../src/scripts/libs/canvas-filter.js';

// Minimal fake DOM whose 2D contexts actually apply brightness(0%) during
// drawImage so the module's native-support render probe caches `true`.
function createFakeDom() {
  class FakeContext2D {
    constructor(canvas) {
      this.canvas = canvas;
      this.filter = 'none';
      this.fillStyle = '#000000';
    }

    fillRect(x, y, width, height) {
      if (this.fillStyle === '#ffffff' && width >= 1 && height >= 1) {
        this.canvas._pixels = new Uint8ClampedArray([255, 255, 255, 255]);
      }
    }

    drawImage(source) {
      if (String(this.filter).includes('brightness(0')) {
        this.canvas._pixels = new Uint8ClampedArray([0, 0, 0, 255]);
        return;
      }
      this.canvas._pixels = new Uint8ClampedArray(
        source?._pixels ?? [0, 0, 0, 0],
      );
    }

    getImageData(x, y, width, height) {
      const length = Math.max(1, width * height) * 4;
      const data = new Uint8ClampedArray(length);
      const pixels = this.canvas._pixels;
      data.set(pixels.subarray(0, Math.min(length, pixels.length)));
      return { data };
    }
  }

  class FakeCanvas {
    constructor() {
      this._width = 300;
      this._height = 150;
      this._ctx = null;
      this._pixels = new Uint8ClampedArray([0, 0, 0, 0]);
      this.style = { filter: '', webkitFilter: '' };
    }

    get width() {
      return this._width;
    }

    set width(value) {
      this._width = value;
      // Assigning canvas.width/height resets the 2D context state, including
      // ctx.filter, matching real browser behaviour.
      if (this._ctx) this._ctx.filter = 'none';
    }

    get height() {
      return this._height;
    }

    set height(value) {
      this._height = value;
      if (this._ctx) this._ctx.filter = 'none';
    }

    getContext(type) {
      if (type !== '2d') return null;
      if (!this._ctx) {
        this._ctx = new FakeContext2D(this);
      }
      return this._ctx;
    }
  }

  return {
    document: {
      createElement(tagName) {
        if (tagName !== 'canvas') {
          throw new Error(`Unsupported fake element: ${tagName}`);
        }
        return new FakeCanvas();
      },
    },
  };
}

test('native CompositedCanvasFilter re-applies ctx.filter after canvas resize', () => {
  const originalDocument = globalThis.document;
  const fakeDom = createFakeDom();
  globalThis.document = fakeDom.document;

  try {
    assert.equal(
      supportsNativeCanvasFilter(),
      true,
      'native-capable fake canvas must make the render probe succeed',
    );

    const canvas = fakeDom.document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.style.filter = 'blur(999px)';
    canvas.style.webkitFilter = 'blur(999px)';

    const filter = new CompositedCanvasFilter(canvas, ctx);
    assert.equal(filter.mode, 'native');

    filter.setBlur(4);
    assert.equal(ctx.filter, 'blur(4px)');
    assert.equal(canvas.style.filter, '');
    assert.equal(canvas.style.webkitFilter, '');

    // Simulate ProjectorWebGL.rescale(): resize the canvas (resetting the 2D
    // context state, including ctx.filter), then apply the same blur value.
    canvas.width = canvas.width + 1;
    assert.equal(
      ctx.filter,
      'none',
      'resizing the fake canvas must reset ctx.filter',
    );

    filter.setBlur(4);
    assert.equal(
      ctx.filter,
      'blur(4px)',
      'repeated setBlur(4) must re-apply ctx.filter after canvas resize',
    );
    assert.equal(canvas.style.filter, '');
    assert.equal(canvas.style.webkitFilter, '');

    // Zero blur still clears the native filter after another resize.
    canvas.width = canvas.width + 1;
    filter.setBlur(0);
    assert.equal(ctx.filter, 'none');
    assert.equal(canvas.style.filter, '');
    assert.equal(canvas.style.webkitFilter, '');
  } finally {
    if (originalDocument === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = originalDocument;
    }
  }
});
