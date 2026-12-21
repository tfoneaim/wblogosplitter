import { describe, expect, it } from "vitest";
import { cropImage, prepareForAnalysis, splitLogo, toPixelBox } from "../src/index.js";
import { blank, contentBox, fillCircle, iconLeftWordmarkRight, letterRow } from "./fixtures.js";

/** The standard fixture drawn three times larger, as a high-resolution original would be. */
function largeOriginal() {
  const img = blank(2700, 1260);
  fillCircle(img, 480, 630, 450);
  letterRow(img, 1410, 1020, 8, 90, 360, 60);
  return img;
}

describe("prepareForAnalysis", () => {
  it("returns small images unchanged", () => {
    const img = iconLeftWordmarkRight();
    expect(prepareForAnalysis(img)).toBe(img);
  });

  it("shrinks the longer edge to the limit and keeps the aspect ratio", () => {
    const out = prepareForAnalysis(largeOriginal(), 1024);
    expect(out.width).toBe(1024);
    expect(out.height).toBe(Math.round(1260 / (2700 / 1024)));
  });

  it("keeps opaque areas opaque and empty areas empty", () => {
    const out = prepareForAnalysis(largeOriginal(), 900);
    const at = (x: number, y: number) => out.data[(y * out.width + x) * 4 + 3];
    expect(at(160, 210)).toBe(255); // centre of the circle
    expect(at(5, 5)).toBe(0); // corner
  });

  it("does not darken the colour of edge pixels", () => {
    const img = blank(400, 400);
    fillCircle(img, 200, 200, 150, [250, 10, 10]);
    const out = prepareForAnalysis(img, 97);
    for (let i = 0; i < out.width * out.height; i++) {
      if (out.data[i * 4 + 3]! > 0) expect(out.data[i * 4]!).toBeGreaterThanOrEqual(249);
    }
  });

  it("gives the same split as the original at a lower resolution", () => {
    const original = largeOriginal();
    const r = splitLogo(prepareForAnalysis(original));
    expect(r.status).toBe("split");
    if (r.status !== "split") return;
    expect(r.layout).toBe("icon_left");
  });
});

describe("cropImage", () => {
  it("maps an analysis box onto the full-resolution original", () => {
    const original = largeOriginal();
    const r = splitLogo(prepareForAnalysis(original));
    if (r.status !== "split") throw new Error("expected a split");
    const icon = cropImage(original, r.icon.relBox);
    const wordmark = cropImage(original, r.wordmark.relBox);
    // The circle is 901 px across in the original; the crop holds all of it plus a little padding.
    expect(contentBox(icon).w).toBe(901);
    expect(icon.width).toBeGreaterThanOrEqual(901);
    expect(icon.width).toBeLessThan(901 * 1.1);
    // All eight letters (8 × 90 + 7 × 60 = 1140 px) are in the wordmark crop.
    expect(contentBox(wordmark).w).toBe(1140);
  });

  it("copies the pixels exactly", () => {
    const img = iconLeftWordmarkRight();
    const rel = { x: 0.5, y: 0.25, w: 0.25, h: 0.5 };
    const out = cropImage(img, rel);
    const box = toPixelBox(rel, img.width, img.height);
    for (const [x, y] of [
      [0, 0],
      [10, 20],
      [box.w - 1, box.h - 1],
    ] as const) {
      const a = (y * out.width + x) * 4;
      const b = ((box.y + y) * img.width + box.x + x) * 4;
      expect(Array.from(out.data.slice(a, a + 4))).toEqual(Array.from(img.data.slice(b, b + 4)));
    }
  });

  it("clamps boxes that reach past the image", () => {
    const img = blank(100, 50);
    const out = cropImage(img, { x: 0.9, y: 0.9, w: 0.5, h: 0.5 });
    expect(out.width).toBe(10);
    expect(out.height).toBe(5);
  });
});
