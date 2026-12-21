/**
 * Test images drawn from primitives: filled circles stand in for icons and
 * rows of rectangles for lettering. The only real logo in this repository is
 * the Wingback example in examples/wingback; add no others, because a
 * trademark cannot be relicensed under MIT.
 */
import type { RgbaImage } from "../src/index.js";

export interface MutableImage extends RgbaImage {
  data: Uint8ClampedArray;
}

type Rgb = [number, number, number];
const INK: Rgb = [20, 20, 20];

/** A fully transparent image. */
export function blank(width: number, height: number): MutableImage {
  return { data: new Uint8ClampedArray(width * height * 4), width, height };
}

/** A fully opaque grey image: no transparent pixel, so no usable alpha channel. */
export function opaqueBlank(width: number, height: number): MutableImage {
  const img = blank(width, height);
  for (let i = 0; i < width * height; i++) {
    img.data.set([200, 200, 200, 255], i * 4);
  }
  return img;
}

export function fillRect(
  img: MutableImage,
  x: number,
  y: number,
  w: number,
  h: number,
  rgb: Rgb = INK,
): void {
  for (let yy = y; yy < y + h; yy++) {
    if (yy < 0 || yy >= img.height) continue;
    for (let xx = x; xx < x + w; xx++) {
      if (xx < 0 || xx >= img.width) continue;
      img.data.set([rgb[0], rgb[1], rgb[2], 255], (yy * img.width + xx) * 4);
    }
  }
}

export function fillCircle(
  img: MutableImage,
  cx: number,
  cy: number,
  r: number,
  rgb: Rgb = INK,
): void {
  for (let yy = Math.floor(cy - r); yy <= Math.ceil(cy + r); yy++) {
    if (yy < 0 || yy >= img.height) continue;
    for (let xx = Math.floor(cx - r); xx <= Math.ceil(cx + r); xx++) {
      if (xx < 0 || xx >= img.width) continue;
      const dx = xx - cx;
      const dy = yy - cy;
      if (dx * dx + dy * dy <= r * r) {
        img.data.set([rgb[0], rgb[1], rgb[2], 255], (yy * img.width + xx) * 4);
      }
    }
  }
}

/** A row of `count` rectangle "letters" on a shared baseline. */
export function letterRow(
  img: MutableImage,
  startX: number,
  baselineY: number,
  count: number,
  letterW = 30,
  letterH = 120,
  gap = 20,
): { box: { x: number; y: number; w: number; h: number } } {
  let x = startX;
  for (let k = 0; k < count; k++) {
    fillRect(img, x, baselineY - letterH, letterW, letterH);
    x += letterW + gap;
  }
  const totalW = count * letterW + (count - 1) * gap;
  return { box: { x: startX, y: baselineY - letterH, w: totalW, h: letterH } };
}

/** The standard case: a circle icon on the left, eight letters on the right. */
export function iconLeftWordmarkRight(): MutableImage {
  const img = blank(900, 420);
  fillCircle(img, 160, 210, 150);
  letterRow(img, 470, 340, 8);
  return img;
}

/** Bounding box of every pixel with alpha 16 or more. */
export function contentBox(img: RgbaImage): { x: number; y: number; w: number; h: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++)
      if (img.data[(y * img.width + x) * 4 + 3]! >= 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}
