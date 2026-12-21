/**
 * Public types shared by every entry point of `@wingbackcloud/logo-splitter`.
 */

/**
 * A decoded RGBA bitmap. `data` is row-major with 4 bytes per pixel
 * (r, g, b, a), exactly the layout of the browser's `ImageData` and of most
 * Node image decoders.
 */
export interface RgbaImage {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

/** An axis-aligned rectangle in pixels. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Same shape as {@link Box}, but every value is a fraction of the image's
 * width or height, in the range [0, 1]. Relative boxes let a crop found on a
 * small analysis raster be applied to the full-resolution original, or to the
 * original SVG, without any rounding drift.
 */
export type RelBox = Box;

/** Where the icon sits relative to the wordmark. */
export type Layout = "icon_left" | "icon_right" | "icon_top";

/** One detected part of the logo. */
export interface LogoPart {
  /** Crop box in pixels of the analysed image (cluster bounds plus padding, clamped). */
  box: Box;
  /** The same crop box relative to the analysed image, in [0, 1]. */
  relBox: RelBox;
  /** Classifier confidence in [0, 1]. A split needs both parts at or above `SPLIT_CONFIDENCE_MIN`. */
  confidence: number;
}

/**
 * Why a logo could not be split. The splitter refuses rather than guesses:
 *
 * - `NO_ALPHA`: the image has no transparent pixel, so the background cannot
 *   be told apart from the logo (JPG, or a PNG flattened onto a colour).
 * - `ICON_ONLY`: one part was found and it reads as an icon.
 * - `WORDMARK_ONLY`: one part was found and it reads as lettering.
 * - `SINGLE_CLUSTER`: icon and wordmark touch or sit too close to be separated.
 * - `AMBIGUOUS`: the shapes do not form one clear icon and one clear wordmark.
 */
export type FailureReason =
  "NO_ALPHA" | "ICON_ONLY" | "WORDMARK_ONLY" | "SINGLE_CLUSTER" | "AMBIGUOUS";

/** The outcome of {@link splitLogo}. */
export type SplitResult =
  | { status: "split"; icon: LogoPart; wordmark: LogoPart; layout: Layout }
  | { status: "not_splittable"; reason: FailureReason };
