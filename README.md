# Logo Splitter

Split a logo into its **icon** and its **wordmark**, as two separate files.

Give it a logo with a transparent background, such as an icon next to the
company name, and you get `logo_icon.svg` and `logo_wordmark.svg` (or `.png`)
back. SVG stays lossless vector; PNG is cut from the original at full
resolution.

- **Deterministic, no AI.** The same file always gives the same result, and
  the method is a few hundred lines you can read ([how it works](docs/ALGORITHM.md)).
- **Refuses instead of guessing.** When there is no clean split, you get a
  reason (`ICON_ONLY`, `SINGLE_CLUSTER`, …), never a wrong crop.
- **Runs anywhere.** The core has no dependencies and no I/O: browser, Web
  Worker, Node, Deno, Bun.
- **Private by design.** In the browser, nothing is uploaded.

| Input                                            | Icon                                                  | Wordmark                                                      |
| ------------------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------------- |
| ![Wingback logo](examples/wingback/wingback.svg) | ![Wingback icon](examples/wingback/wingback_icon.svg) | ![Wingback wordmark](examples/wingback/wingback_wordmark.svg) |

**No code needed?** Use it in your browser at
**[wingback.cloud/tools/logo-splitter](https://wingback.cloud/tools/logo-splitter/)**.

## Packages

| Package                                                  | What it is                                                                                                                |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| [`@wingbackcloud/logo-splitter`](packages/logo-splitter) | The library. Pure core plus a `/browser` entry point that turns a `File` into two `Blob`s. No dependencies.               |
| [`@wingbackcloud/logo-splitter-cli`](packages/cli)       | The `logo-splitter` command and a Node API for files on disk. Uses pngjs and resvg, so the library stays dependency-free. |

## Command line

```sh
npx @wingbackcloud/logo-splitter-cli logo.svg
# ✓ logo.svg: split, icon left
#   → logo_icon.svg
#   → logo_wordmark.svg

npx @wingbackcloud/logo-splitter-cli --out parts/ brand/*.png
npx @wingbackcloud/logo-splitter-cli --json --dry-run logo.png
```

Exit code 0 when every file split, 2 when at least one could not be split
(the reason is printed), 1 on a read or usage error.

## In the browser

```ts
import { splitFile } from "@wingbackcloud/logo-splitter/browser";

const { result, parts, extension } = await splitFile(file); // a File from <input type="file"> or a drop
if (result.status === "split") {
  download(parts.icon, `logo_icon.${extension}`);
  download(parts.wordmark, `logo_wordmark.${extension}`);
} else {
  console.log(result.reason); // "NO_ALPHA" | "ICON_ONLY" | "WORDMARK_ONLY" | "SINGLE_CLUSTER" | "AMBIGUOUS"
}
```

## The pure core

Bring your own decoder; the core only needs RGBA pixels.

```ts
import { splitLogo, prepareForAnalysis, cropImage } from "@wingbackcloud/logo-splitter";

const original = { data, width, height }; // RGBA, e.g. from ImageData or sharp().raw()
const result = splitLogo(prepareForAnalysis(original)); // analyse at ≤1024 px
if (result.status === "split") {
  const icon = cropImage(original, result.icon.relBox); // full-resolution crop
}
```

The full API is in the [library README](packages/logo-splitter/README.md).

## What it can and cannot do

It splits logos where the icon and the wordmark are **separate shapes with
some space between them**: icon left, icon right, or icon above the
wordmark. It handles i-dots, accents and ® marks, icons that sit close to
the lettering, and SVGs from Illustrator, Figma, Inkscape and hand-written
markup.

It does **not**:

- remove backgrounds: a JPG or a PNG on a solid colour is refused with `NO_ALPHA`;
- separate an icon that touches the lettering or sits between or inside the
  words at letter height: refused, usually as `SINGLE_CLUSTER` or
  `WORDMARK_ONLY`;
- split stacked multi-line wordmarks with no icon, or logos with several icons.

The [known limitations](docs/ALGORITHM.md#known-limitations) are listed in
full.

## Development

```sh
pnpm install
pnpm check            # format, build, typecheck, all unit tests
pnpm --filter @wingbackcloud/logo-splitter test:browser   # Chromium, Firefox, WebKit smoke test
```

Docs: [how the algorithm works](docs/ALGORITHM.md) ·
[design decisions](docs/DECISIONS.md) · [changelog](CHANGELOG.md) ·
[contributing](CONTRIBUTING.md)

## License

[MIT](LICENSE). The Wingback logo in `examples/wingback` is a trademark of
Wingback and is not covered by the licence.
