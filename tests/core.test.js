// Development only. Run with: node --test tests/core.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "twitch_ascii.html"), "utf8");
const source = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const Core = new Function(`${source}; return Core;`)();

const defaults = { brightness: 0, contrast: 0, invert: false, style: "solid" };
const BLANK_LINE = "\u2800".repeat(30);

// Builds a prepared image; pixel(x, y) returns [gray, alpha].
function makeImage(width, height, pixel) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [gray, alpha = 255] = pixel(x, y);
      rgba.set([gray, gray, gray, alpha], (y * width + x) * 4);
    }
  }
  return Core.prepare(rgba, width, height);
}

function countDots(text) {
  let total = 0;
  for (const char of text.replaceAll("\n", "")) {
    for (let bits = char.charCodeAt(0) - 0x2800; bits; bits >>= 1) total += bits & 1;
  }
  return total;
}

test("each dot maps to its Unicode Braille bit", () => {
  const expected = [["⠁", "⠈"], ["⠂", "⠐"], ["⠄", "⠠"], ["⡀", "⢀"]];
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 2; x++) {
      const dots = new Uint8Array(8);
      dots[y * 2 + x] = 1;
      assert.equal(Core.encode(dots, 2, 4), `\u2800\n${expected[y][x]}`);
    }
  }
});

test("output follows the size and character rules for any image shape", () => {
  for (const [w, h] of [[60, 56], [4000, 3000], [100, 5000], [5000, 100], [10000, 1], [1, 10000], [1, 1], [7, 9]]) {
    const size = Core.fitSize(w, h);
    assert.ok(size.width >= 1 && size.width <= 60 && size.height >= 1 && size.height <= 56);
    const image = makeImage(size.width, size.height, (x, y) => [(x * 37 + y * 11) % 256]);
    for (const style of ["solid", "shaded"]) {
      const text = Core.convert(image, { ...defaults, style });
      const lines = text.split("\n");
      assert.ok(lines.length >= 2 && lines.length <= 15);
      assert.equal(lines[0], BLANK_LINE);
      for (const line of lines) assert.match(line, /^[\u2800-\u28ff]{30}$/);
      assert.ok(text.length <= 464);
    }
  }
});

test("a full-size image gives exactly 464 characters", () => {
  assert.equal(Core.convert(makeImage(60, 56, () => [255]), defaults).length, 464);
});

test("narrow images are centered, and padding stays off when inverted", () => {
  const text = Core.convert(makeImage(20, 56, () => [0]), { ...defaults, invert: true });
  const line = "\u2800".repeat(10) + "⣿".repeat(10) + "\u2800".repeat(10);
  assert.deepEqual(text.split("\n").slice(1), Array(14).fill(line));
});

test("transparent pixels stay off in both styles, inverted or not", () => {
  const image = makeImage(60, 56, () => [128, 0]);
  for (const style of ["solid", "shaded"]) {
    for (const invert of [false, true]) {
      assert.equal(countDots(Core.convert(image, { ...defaults, style, invert })), 0);
    }
  }
});

test("invert flips every dot of an opaque image in Solid style", () => {
  const image = makeImage(60, 56, (x, y) => [(x * 37 + y * 11) % 256]);
  const normal = countDots(Core.convert(image, defaults));
  const inverted = countDots(Core.convert(image, { ...defaults, invert: true }));
  assert.equal(normal + inverted, 60 * 56);
});

test("brightness and contrast change the result in both styles", () => {
  const dark = makeImage(60, 56, (x) => [x * 2]); // 0 to 118, all below the threshold
  for (const style of ["solid", "shaded"]) {
    const count = (change) => countDots(Core.convert(dark, { ...defaults, style, ...change }));
    assert.ok(count({ brightness: 40 }) > count({}));
    assert.notEqual(count({ contrast: 80 }), count({}));
    assert.equal(count({ brightness: 100, contrast: 0 }), 60 * 56);
    assert.equal(count({ brightness: -100 }), 0);
  }
});

test("Shaded style keeps the average brightness of flat grays", () => {
  for (const gray of [32, 64, 128, 192, 224]) {
    const text = Core.convert(makeImage(60, 56, () => [gray]), { ...defaults, style: "shaded" });
    assert.ok(Math.abs(countDots(text) / (60 * 56) - gray / 255) < 0.03, `gray ${gray}`);
  }
});
