/**
 * Pure raster helpers: shrink an image for analysis, and crop the original at
 * full resolution. Both are plain array code, so the browser, Node and tests
 * get identical pixels and therefore identical splits.
 */
import { ANALYSIS_LONG_EDGE } from "./constants.js";
import type { Box, RelBox, RgbaImage } from "./types.js";

/**
 * Shrinks an image so its longer edge is at most `maxLongEdge`, averaging
 * every source pixel that a target pixel covers (area averaging, with
 * premultiplied alpha so transparent edges do not darken). Images that are
 * already small enough are returned unchanged, never enlarged.
 *
 * @param img The decoded original.
 * @param maxLongEdge Longer edge of the result; defaults to ANALYSIS_LONG_EDGE.
 * @returns The original object when no shrinking is needed, otherwise a new image.
 */
export function prepareForAnalysis(img: RgbaImage, maxLongEdge = ANALYSIS_LONG_EDGE): RgbaImage {
  const longEdge = Math.max(img.width, img.height);
  if (longEdge <= maxLongEdge) return img;
  const scale = longEdge / maxLongEdge;
  const dstW = Math.max(1, Math.round(img.width / scale));
  const dstH = Math.max(1, Math.round(img.height / scale));
  const sx = img.width / dstW;
  const sy = img.height / dstH;
  const out = new Uint8ClampedArray(dstW * dstH * 4);
  const src = img.data;

  for (let dy = 0; dy < dstH; dy++) {
    const y0 = dy * sy;
    const y1 = y0 + sy;
    for (let dx = 0; dx < dstW; dx++) {
      const x0 = dx * sx;
      const x1 = x0 + sx;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let weightSum = 0;
      for (let y = Math.floor(y0); y < Math.ceil(y1) && y < img.height; y++) {
        const wy = Math.min(y + 1, y1) - Math.max(y, y0);
        for (let x = Math.floor(x0); x < Math.ceil(x1) && x < img.width; x++) {
          const w = (Math.min(x + 1, x1) - Math.max(x, x0)) * wy;
          const i = (y * img.width + x) * 4;
          const alpha = src[i + 3]! / 255;
          r += src[i]! * alpha * w;
          g += src[i + 1]! * alpha * w;
          b += src[i + 2]! * alpha * w;
          a += alpha * w;
          weightSum += w;
        }
      }
      const o = (dy * dstW + dx) * 4;
      if (a > 0) {
        out[o] = r / a;
        out[o + 1] = g / a;
        out[o + 2] = b / a;
      }
      out[o + 3] = weightSum > 0 ? (a / weightSum) * 255 : 0;
    }
  }
  return { data: out, width: dstW, height: dstH };
}

/** Converts a relative box to whole pixels inside an image of the given size. */
export function toPixelBox(rel: RelBox, width: number, height: number): Box {
  const x = Math.max(0, Math.min(Math.round(rel.x * width), width - 1));
  const y = Math.max(0, Math.min(Math.round(rel.y * height), height - 1));
  const w = Math.max(1, Math.min(Math.round(rel.w * width), width - x));
  const h = Math.max(1, Math.min(Math.round(rel.h * height), height - y));
  return { x, y, w, h };
}

/**
 * Cuts a part out of an image. Pass the original, not the analysis raster:
 * the relative box from `splitLogo` maps onto any resolution, so the result
 * keeps the original's full sharpness.
 *
 * @param img The image to crop, usually the full-resolution original.
 * @param rel The part's `relBox` from a split result.
 * @returns A new image containing only that part, with its transparency.
 */
export function cropImage(img: RgbaImage, rel: RelBox): RgbaImage {
  const { x, y, w, h } = toPixelBox(rel, img.width, img.height);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row++) {
    const from = ((y + row) * img.width + x) * 4;
    out.set(img.data.subarray(from, from + w * 4), row * w * 4);
  }
  return { data: out, width: w, height: h };
}
