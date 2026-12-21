# How the splitter works

The splitter is classic image analysis: no machine learning, no network, no
randomness. Every threshold is a named, exported constant in
[`constants.ts`](../packages/logo-splitter/src/constants.ts). The whole method
lives in [`split.ts`](../packages/logo-splitter/src/split.ts).

```mermaid
flowchart LR
  A[File] --> B{SVG?}
  B -- yes --> C[Rasterise at 1024 px long edge]
  B -- no --> D[Decode at full size] --> E[Shrink to ≤1024 px]
  C --> F[splitLogo]
  E --> F
  F -- split --> G[relative boxes]
  F -- not_splittable --> H[reason]
  G --> I[cropSvg on the SVG text: lossless]
  G --> J[cropImage on the full-size original: PNG]
```

## 1. Prepare: analyse small, cut big

The analysis runs on a raster whose longer edge is at most
`ANALYSIS_LONG_EDGE` (1024 px). The thresholds are relative, so resolution
does not change the answer, but the connected-component pass is linear in
the pixel count, and a 6000 px original would be slow for nothing.

- **Raster input** is shrunk by `prepareForAnalysis`: area averaging with
  premultiplied alpha, so transparent edges do not darken. It is plain array
  code, so the browser, Node and the tests produce identical pixels and
  therefore identical results.
- **SVG input** is rendered at exactly 1024 px on its longer edge, scaled up
  as well as down, because a small declared size says nothing about the
  drawing's detail.

`splitLogo` returns every box twice: in pixels of the analysed raster
(`box`) and relative to it, from 0 to 1 (`relBox`). The relative box is what
the export uses, so a crop found at 1024 px lands on the same spot in a
4000 px PNG or in the SVG's own coordinate space.

## 2. Alpha gate

If no pixel has an alpha below `ALPHA_THRESHOLD` (16), the image has no
transparent background. Telling a logo apart from a solid background is
background removal, which this library deliberately does not do (see
[DECISIONS](DECISIONS.md#d-08-no-background-removal)), so the image is refused with `NO_ALPHA`.

## 3. Shapes

Every pixel with alpha ≥ 16 is "ink". Connected-component labelling (eight
neighbours, an explicit stack rather than recursion) finds every separate
shape and its bounding box and area.

Shapes smaller than `NOISE_AREA_FRACTION` (0.05 %) of the image are set
aside as noise: i-dots, accents, ® and ™ marks, specks. They are not used to
decide anything, but they are taken back into a part's crop later (step 7).

## 4. Groups

Two shapes join the same group when the horizontal gap between their boxes
is below `CLUSTER_GAP_FACTOR` (0.6) × the median shape height, joined with
union-find. Letters in a word sit closer than that; an icon usually sits
further away.

When everything ends up in **one** group, two more attempts are made:

1. **Stacked logo.** The group is split at a horizontal seam: a vertical gap
   larger than the same threshold. Exactly one seam is required. With none
   the parts are really merged; with two or more (a multi-line wordmark,
   say) it is ambiguous, and nothing is split.
2. **Icon close to the lettering.** A very common layout puts a tall icon
   snugly next to the wordmark, closer than the threshold. If the tallest
   shape is at least `ICON_OUTLIER_HEIGHT_FACTOR` (1.8) × the median height of
   the others, sits at the left or right end, and is separated from the rest
   by a real gap (more than zero pixels), it is peeled off as the icon.

## 5. Classification

Each group is scored twice, from five features: number of shapes, fill
ratio (ink ÷ box area), aspect ratio (width ÷ height), spread of letter
heights, and spread of letter bottoms (the baseline). For height and
baseline, shapes shorter than half the group's median are ignored, so a dot
on an i cannot make clean lettering look ragged.

**Wordmark confidence**

| Weight | Score                                                              |
| -----: | ------------------------------------------------------------------ |
|   0.35 | Number of shapes: 1 → 0, 3 or more (`WORDMARK_MIN_COMPONENTS`) → 1 |
|   0.25 | Even letter heights (spread below `WORDMARK_HEIGHT_VAR_MAX`)       |
|   0.15 | A shared baseline (same measure on the bottoms)                    |
|   0.25 | Wideness: aspect 1 → 0, aspect 3 or more → 1                       |

**Icon confidence**

| Weight | Score                                                                                  |
| -----: | -------------------------------------------------------------------------------------- |
|   0.50 | Compactness: at most two shapes, or one dense blob (fill 0.3 → 0, 0.7 → 1)             |
|   0.50 | Aspect ratio inside 0.5–2.0 (`ICON_ASPECT_MIN`–`ICON_ASPECT_MAX`), falling off outside |

Each group takes the kind with the higher score; ties go to icon.

## 6. Decision

A split needs **exactly one** icon group and **exactly one** wordmark group,
both at or above `SPLIT_CONFIDENCE_MIN` (0.7). Anything else fails with the
most specific reason:

| Situation                                                 | Reason           |
| --------------------------------------------------------- | ---------------- |
| One group with a tall shape among short ones (fused icon) | `SINGLE_CLUSTER` |
| One group, confidently lettering                          | `WORDMARK_ONLY`  |
| One group, confidently an icon                            | `ICON_ONLY`      |
| One group, neither                                        | `SINGLE_CLUSTER` |
| Several groups, only lettering is confident               | `WORDMARK_ONLY`  |
| Several groups, only icons are confident                  | `ICON_ONLY`      |
| Anything else (two icons, nothing confident, empty image) | `AMBIGUOUS`      |

**Layout.** If the icon's centre is further from the wordmark's vertically
than horizontally, the two overlap horizontally, and the icon is above,
the layout is `icon_top`. Otherwise `icon_left` or `icon_right` by the order
of the centres.

## 7. Crop boxes

A part's box is its group's box, plus every noise shape whose centre lies
inside the group's x span and within half a median height above or below it.
That brings back i-dots and umlauts above the letters and ® marks beside
them. Then `CROP_PADDING_FRACTION` (2 %) of the box is added on each side,
clamped to the image.

## 8. Export

- **Raster:** `cropImage` cuts the relative box from the full-resolution
  original. No resampling; the pixels are copied as they are.
- **SVG:** `cropSvg` writes a new SVG whose `viewBox` is the part's box in
  the original's coordinates, and nests the whole original inside it. The
  vector paths, gradients and styles are not touched. Two things are
  rewritten, both on the original's root element only: an explicit `width`
  and `height` (so the nested document keeps its size), and the entities an
  Illustrator doctype declares (`&ns_svg;` and the like), which are written
  out before the doctype is removed.

## Known limitations

- **No background removal.** JPG, or PNG on a solid colour: `NO_ALPHA`.
- **Touching or embedded icons.** An icon that touches the letters, overlaps
  them, or sits between words at letter height cannot be told apart from a
  letter by shape alone. Refused, usually `SINGLE_CLUSTER` or `WORDMARK_ONLY`.
- **More than two parts.** Several icons, a tagline under the wordmark, or a
  wordmark on two lines: `AMBIGUOUS` or a refusal by the single-seam rule.
- **Single-letter or very short wordmarks** score low on "number of shapes"
  and may read as an icon.
- **Hidden shapes in SVG parts.** An SVG part contains the whole original;
  the rest is only outside the `viewBox`. Browsers and `<img>` show just the
  part, but a vector editor may show the other shapes outside the artboard.
- **SVGs that depend on outside resources.** A browser renders an SVG loaded
  as an image without external images or web fonts, and the CLI uses system
  fonts. Logos with live `<text>` in a web font, or with linked images, can
  render differently for the analysis than in a design tool. Outlined text
  (the usual case for logos) is not affected.
- **Physical units.** An SVG sized in `mm`, `cm`, `in`, `pt`, `em` or `%` is
  sized from its `viewBox` instead (or 300 × 150 without one).
- **resvg and nested `<svg>`.** The CLI's renderer clips doubly nested
  `<svg>` elements wrongly once a window is offset. The splitter's own output
  avoids that by nesting only one level; an input SVG that itself contains
  nested, offset `<svg>` elements may rasterise incorrectly in the CLI
  (browsers are not affected).
