/**
 * Node API of `@wingbackcloud/logo-splitter-cli`: split logo files on disk.
 *
 * PNG files are decoded with pngjs (pure JavaScript). SVG files are
 * rasterised for the analysis with resvg, and the parts are cut from the SVG
 * text losslessly, exactly as in the browser.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { PNG } from "pngjs";
import {
  ANALYSIS_LONG_EDGE,
  analysisSize,
  cropImage,
  cropSvg,
  prepareForAnalysis,
  renderableSvg,
  splitLogo,
  type FailureReason,
  type RgbaImage,
  type SplitResult,
} from "@wingbackcloud/logo-splitter";

/** Decodes PNG bytes into RGBA. */
export function decodePng(bytes: Uint8Array): RgbaImage {
  const png = PNG.sync.read(Buffer.from(bytes));
  return { data: new Uint8ClampedArray(png.data), width: png.width, height: png.height };
}

/** Encodes RGBA as PNG bytes. */
export function encodePng(img: RgbaImage): Buffer {
  const png = new PNG({ width: img.width, height: img.height });
  png.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
  return PNG.sync.write(png);
}

/**
 * Rasterises SVG text at an exact size with resvg. System fonts are loaded,
 * so logos that use live `<text>` render with a close match rather than blank.
 */
export function rasterizeSvg(svg: string, width: number, height: number): RgbaImage {
  const rendered = new Resvg(renderableSvg(svg, width, height), {
    fitTo: { mode: "original" },
    font: { loadSystemFonts: true },
  }).render();
  return {
    data: new Uint8ClampedArray(rendered.pixels),
    width: rendered.width,
    height: rendered.height,
  };
}

/** Plain-English explanation of each failure reason, for people. */
export const REASON_TEXT: Record<FailureReason, string> = {
  NO_ALPHA:
    "The image has no transparent background, so the logo cannot be told apart from it. Use a PNG with transparency or an SVG.",
  ICON_ONLY: "Only an icon was found. There is no separate wordmark to split off.",
  WORDMARK_ONLY: "Only lettering was found. There is no separate icon to split off.",
  SINGLE_CLUSTER: "The icon and the wordmark touch or sit too close together to separate safely.",
  AMBIGUOUS: "No single clear icon and single clear wordmark could be identified.",
};

/** Formats the splitter can read from disk. */
export type InputKind = "svg" | "png";

/** Which reader a file needs, from its extension and, failing that, its first bytes. */
export function inputKind(path: string, bytes: Uint8Array): InputKind | null {
  const ext = extname(path).toLowerCase();
  if (ext === ".svg") return "svg";
  if (ext === ".png") return "png";
  const pngSignature = [0x89, 0x50, 0x4e, 0x47];
  if (pngSignature.every((b, i) => bytes[i] === b)) return "png";
  const head = Buffer.from(bytes.subarray(0, 1024)).toString("utf8");
  return /<svg\b/i.test(head) ? "svg" : null;
}

/** The result of splitting one file in memory. */
export interface BufferSplit {
  result: SplitResult;
  kind: InputKind;
  /** The image the analysis ran on. */
  analysis: RgbaImage;
  /** The parts' bytes when the split succeeded: SVG text for SVG input, PNG for PNG input. */
  parts?: { icon: Buffer; wordmark: Buffer };
}

/**
 * Splits a logo held in memory.
 *
 * @param bytes The file's contents.
 * @param kind `svg` or `png`.
 * @param analysisLongEdge Longer edge of the analysis raster, default 1024.
 */
export function splitBuffer(
  bytes: Uint8Array,
  kind: InputKind,
  analysisLongEdge = ANALYSIS_LONG_EDGE,
): BufferSplit {
  if (kind === "svg") {
    const svg = Buffer.from(bytes).toString("utf8");
    const size = analysisSize(svg, analysisLongEdge);
    const analysis = rasterizeSvg(svg, size.width, size.height);
    const result = splitLogo(analysis);
    const split: BufferSplit = { result, kind, analysis };
    if (result.status === "split") {
      split.parts = {
        icon: Buffer.from(cropSvg(svg, result.icon.relBox), "utf8"),
        wordmark: Buffer.from(cropSvg(svg, result.wordmark.relBox), "utf8"),
      };
    }
    return split;
  }
  const original = decodePng(bytes);
  const analysis = prepareForAnalysis(original, analysisLongEdge);
  const result = splitLogo(analysis);
  const split: BufferSplit = { result, kind, analysis };
  if (result.status === "split") {
    split.parts = {
      icon: encodePng(cropImage(original, result.icon.relBox)),
      wordmark: encodePng(cropImage(original, result.wordmark.relBox)),
    };
  }
  return split;
}

/** What {@link splitPath} did with one file. */
export interface PathSplit {
  input: string;
  result: SplitResult;
  /** Paths written, when the split succeeded. */
  written?: { icon: string; wordmark: string };
}

/**
 * Splits a logo file and writes `<name>_icon.<ext>` and `<name>_wordmark.<ext>`.
 *
 * @param input Path to a PNG or SVG.
 * @param options.outDir Where to write the parts; defaults to the input's folder.
 * @param options.dryRun Analyse only, write nothing.
 * @throws When the file cannot be read or is neither PNG nor SVG.
 */
export async function splitPath(
  input: string,
  options: { outDir?: string; dryRun?: boolean } = {},
): Promise<PathSplit> {
  const bytes = await readFile(input);
  const kind = inputKind(input, bytes);
  if (!kind) {
    throw new Error(
      `${input}: not a PNG or SVG file. JPG has no transparency and cannot be split; export the logo as PNG or SVG.`,
    );
  }
  let split: BufferSplit;
  try {
    split = splitBuffer(bytes, kind);
  } catch (error) {
    throw new Error(
      `${input}: could not be read as ${kind.toUpperCase()} (${(error as Error).message})`,
    );
  }
  const { result, parts } = split;
  if (!parts || options.dryRun) return { input, result };

  const outDir = options.outDir ?? dirname(input);
  await mkdir(outDir, { recursive: true });
  const stem = basename(input, extname(input));
  const written = {
    icon: join(outDir, `${stem}_icon.${kind}`),
    wordmark: join(outDir, `${stem}_wordmark.${kind}`),
  };
  await Promise.all([
    writeFile(written.icon, parts.icon),
    writeFile(written.wordmark, parts.wordmark),
  ]);
  return { input, result, written };
}
