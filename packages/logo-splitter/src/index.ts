/**
 * `@wingbackcloud/logo-splitter`: split a logo into its icon and its wordmark.
 *
 * This entry point is pure and runs anywhere (browser, Web Worker, Node,
 * Deno, Bun). For a file-in, files-out helper in the browser, import
 * `@wingbackcloud/logo-splitter/browser`; for the command line, use
 * `@wingbackcloud/logo-splitter-cli`.
 */
export type {
  Box,
  FailureReason,
  Layout,
  LogoPart,
  RelBox,
  RgbaImage,
  SplitResult,
} from "./types.js";
export * from "./constants.js";
export { splitLogo, hasTransparency } from "./split.js";
export { prepareForAnalysis, cropImage, toPixelBox } from "./raster.js";
export { svgSize, renderableSvg, analysisSize, cropSvg } from "./svg.js";
