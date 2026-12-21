# Changelog

Both packages are released together with the same version number.

## 0.1.0 (unreleased)

First release.

- `@wingbackcloud/logo-splitter`: `splitLogo`, `prepareForAnalysis`, `cropImage`,
  `cropSvg`, `svgSize`, `analysisSize`, `renderableSvg`, `hasTransparency`,
  and the `/browser` entry point with `splitFile`, `decodeImage`,
  `rasterizeSvg`, `encodePng` and `isSvgFile`.
- `@wingbackcloud/logo-splitter-cli`: the `logo-splitter` command (`--out`,
  `--dry-run`, `--json`) and the Node API `splitPath` and `splitBuffer`.
- SVG exports from Adobe Illustrator with doctype entities are supported.
