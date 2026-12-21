/**
 * `@wingbackcloud/logo-splitter/browser`: from a dropped file to two finished
 * files, entirely in the browser. Nothing is uploaded anywhere.
 *
 * Raster files (PNG, WebP, GIF) are decoded with `createImageBitmap`, so they
 * also work inside a Web Worker. SVG files are rasterised for the analysis
 * through an `<img>` element, which needs the main thread (`document`); the
 * parts themselves are cut losslessly from the SVG text.
 */
import { ANALYSIS_LONG_EDGE } from "./constants.js";
import { cropImage, prepareForAnalysis } from "./raster.js";
import { splitLogo } from "./split.js";
import { analysisSize, cropSvg, renderableSvg } from "./svg.js";
import type { RgbaImage, SplitResult } from "./types.js";

export * from "./index.js";

/** What {@link splitFile} returns. */
export interface FileSplit {
  /** The split, or the reason it was refused. */
  result: SplitResult;
  /** `svg` when the input was an SVG (parts are SVG), `raster` otherwise (parts are PNG). */
  kind: "svg" | "raster";
  /** The image the analysis ran on, for drawing the detected boxes over a preview. */
  analysis: RgbaImage;
  /** The parts as files, present only when the split succeeded. */
  parts?: { icon: Blob; wordmark: Blob };
  /** File extension of the parts, without the dot. */
  extension: "svg" | "png";
}

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;

function makeCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function context2d(
  canvas: AnyCanvas,
): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  const ctx = canvas.getContext("2d") as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new Error("logo-splitter: 2D canvas is not available");
  return ctx;
}

function readPixels(source: CanvasImageSource, width: number, height: number): RgbaImage {
  const canvas = makeCanvas(width, height);
  const ctx = context2d(canvas);
  ctx.drawImage(source, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  return { data, width, height };
}

/**
 * Whether a file is an SVG, by its MIME type or, when that is missing (some
 * drag sources send none), by its first bytes.
 */
export async function isSvgFile(file: Blob): Promise<boolean> {
  if (file.type === "image/svg+xml") return true;
  if (file.type && file.type !== "text/xml" && file.type !== "application/xml") return false;
  const head = await file.slice(0, 1024).text();
  return /<svg\b/i.test(head);
}

/**
 * Decodes a raster image file (PNG, WebP, GIF, …) into RGBA at its full size.
 *
 * @throws When the browser cannot decode the file.
 */
export async function decodeImage(file: Blob): Promise<RgbaImage> {
  // Ask for the raw pixels: no colour-space conversion, no premultiplication,
  // so the alpha channel the splitter depends on arrives as stored.
  const bitmap = await createImageBitmap(file, {
    premultiplyAlpha: "none",
    colorSpaceConversion: "none",
  });
  try {
    return readPixels(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

/**
 * Rasterises SVG text at an exact size. Main thread only: it draws the SVG
 * through an `<img>` element, the only way browsers render SVG to pixels.
 *
 * @throws When the SVG cannot be rendered (invalid markup, or no `document`).
 */
export async function rasterizeSvg(svg: string, width: number, height: number): Promise<RgbaImage> {
  if (typeof document === "undefined") {
    throw new Error("logo-splitter: SVG rasterising needs the main thread (document)");
  }
  const url = URL.createObjectURL(
    new Blob([renderableSvg(svg, width, height)], { type: "image/svg+xml" }),
  );
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return readPixels(img, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Encodes RGBA pixels as a PNG file. */
export async function encodePng(img: RgbaImage): Promise<Blob> {
  const canvas = makeCanvas(img.width, img.height);
  const ctx = context2d(canvas);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type: "image/png" });
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG encoding failed"))),
      "image/png",
    ),
  );
}

/** Options for {@link splitFile}. */
export interface SplitFileOptions {
  /** Longer edge of the analysis raster in pixels. Defaults to ANALYSIS_LONG_EDGE (1024). */
  analysisLongEdge?: number;
}

/**
 * Splits a logo file into an icon file and a wordmark file.
 *
 * SVG in gives SVG out (lossless); any raster format in gives PNG out, cut
 * from the original at full resolution. The analysis itself always runs on a
 * raster of at most `analysisLongEdge` pixels.
 *
 * @param file A PNG, WebP, GIF or SVG with a transparent background.
 * @returns The split result and, when it succeeded, the two part files.
 * @throws When the file cannot be decoded at all; a logo that decodes but
 *   cannot be split is a normal `not_splittable` result, not an error.
 */
export async function splitFile(file: Blob, options: SplitFileOptions = {}): Promise<FileSplit> {
  const longEdge = options.analysisLongEdge ?? ANALYSIS_LONG_EDGE;

  if (await isSvgFile(file)) {
    const svg = await file.text();
    const size = analysisSize(svg, longEdge);
    const analysis = await rasterizeSvg(svg, size.width, size.height);
    const result = splitLogo(analysis);
    const split: FileSplit = { result, kind: "svg", analysis, extension: "svg" };
    if (result.status === "split") {
      const asFile = (text: string) => new Blob([text], { type: "image/svg+xml" });
      split.parts = {
        icon: asFile(cropSvg(svg, result.icon.relBox)),
        wordmark: asFile(cropSvg(svg, result.wordmark.relBox)),
      };
    }
    return split;
  }

  const original = await decodeImage(file);
  const analysis = prepareForAnalysis(original, longEdge);
  const result = splitLogo(analysis);
  const split: FileSplit = { result, kind: "raster", analysis, extension: "png" };
  if (result.status === "split") {
    const [icon, wordmark] = await Promise.all([
      encodePng(cropImage(original, result.icon.relBox)),
      encodePng(cropImage(original, result.wordmark.relBox)),
    ]);
    split.parts = { icon, wordmark };
  }
  return split;
}
