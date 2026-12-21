# @wingbackcloud/logo-splitter

Split a logo into its icon and its wordmark. Deterministic, no AI, no
dependencies; runs in the browser, in Web Workers and in Node.

```sh
npm install @wingbackcloud/logo-splitter
```

Prefer a command line? See
[`@wingbackcloud/logo-splitter-cli`](https://www.npmjs.com/package/@wingbackcloud/logo-splitter-cli).
No code at all? [wingback.cloud/tools/logo-splitter](https://wingback.cloud/tools/logo-splitter/).

## Browser: file in, files out

```ts
import { splitFile } from "@wingbackcloud/logo-splitter/browser";

const split = await splitFile(file);
// split.result   → { status: "split", icon, wordmark, layout } | { status: "not_splittable", reason }
// split.parts    → { icon: Blob, wordmark: Blob } when it split
// split.extension → "svg" for SVG input (lossless), "png" otherwise (full resolution)
// split.analysis → the RGBA raster the analysis ran on, to draw the boxes over a preview
```

SVG input is rasterised through an `<img>`, which needs the main thread. PNG,
WebP and GIF input also works in a Web Worker.

Also exported from `/browser`: `decodeImage(blob)`, `rasterizeSvg(svg, w, h)`,
`encodePng(rgba)`, `isSvgFile(blob)`, and everything from the core.

## Core

All pure functions over plain data.

| Function                             | Does                                                                                      |
| ------------------------------------ | ----------------------------------------------------------------------------------------- |
| `splitLogo(rgba)`                    | Finds the icon and the wordmark. Returns boxes in pixels and relative (`relBox`, 0–1).    |
| `prepareForAnalysis(rgba, maxEdge?)` | Shrinks to ≤1024 px (area averaging). Run `splitLogo` on this, not on a 6000 px original. |
| `cropImage(rgba, relBox)`            | Cuts a part from any resolution, usually the original.                                    |
| `cropSvg(svgText, relBox)`           | Cuts a part from an SVG without touching its vector data.                                 |
| `svgSize(svgText)`                   | The SVG's intrinsic size, as browsers work it out.                                        |
| `analysisSize(svgText, longEdge)`    | The raster size to analyse an SVG at.                                                     |
| `renderableSvg(svgText, w, h)`       | The SVG wrapped to render at exactly `w × h`, for your own rasteriser.                    |
| `hasTransparency(rgba)`              | Whether any pixel is transparent.                                                         |

Types: `RgbaImage`, `Box`, `RelBox`, `LogoPart`, `Layout`
(`icon_left | icon_right | icon_top`), `FailureReason`, `SplitResult`.

Every threshold is exported as a constant (`SPLIT_CONFIDENCE_MIN`,
`CLUSTER_GAP_FACTOR`, …) and documented in
[docs/ALGORITHM.md](https://github.com/tfoneaim/wblogosplitter/blob/main/docs/ALGORITHM.md).

### With your own decoder (example: sharp in Node)

```ts
import sharp from "sharp";
import { splitLogo, prepareForAnalysis, cropImage } from "@wingbackcloud/logo-splitter";

const { data, info } = await sharp("logo.png")
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
const original = { data, width: info.width, height: info.height };
const result = splitLogo(prepareForAnalysis(original));
```

## Failure reasons

| Reason           | Meaning                                                                       |
| ---------------- | ----------------------------------------------------------------------------- |
| `NO_ALPHA`       | No transparent pixel: the logo cannot be told apart from its background.      |
| `ICON_ONLY`      | One part, and it reads as an icon.                                            |
| `WORDMARK_ONLY`  | One part, and it reads as lettering.                                          |
| `SINGLE_CLUSTER` | Icon and wordmark touch or sit too close to separate safely.                  |
| `AMBIGUOUS`      | Not one clear icon and one clear wordmark (several icons, an empty image, …). |

## License

MIT
