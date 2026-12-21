# @wingbackcloud/logo-splitter-cli

Split logo files into icon and wordmark files from the command line.

```sh
npx @wingbackcloud/logo-splitter-cli logo.svg
# ✓ logo.svg: split, icon left
#   → logo_icon.svg
#   → logo_wordmark.svg
```

```
Usage: logo-splitter [options] <file...>

  -o, --out <dir>   Write the parts here (default: next to each input)
      --dry-run     Analyse only, write nothing
      --json        Print machine-readable results
  -h, --help        Show this help
  -v, --version     Show the version
```

- PNG in gives PNG out, cut from the original at full resolution.
- SVG in gives lossless SVG out.
- The logo needs a transparent background; JPG is refused.
- Exit code 0 when every file split, 2 when at least one could not be split,
  1 on a read or usage error.

## Node API

```ts
import { splitPath, splitBuffer } from "@wingbackcloud/logo-splitter-cli";

const { result, written } = await splitPath("logo.svg", { outDir: "parts" });
const { result, parts } = splitBuffer(bytes, "png"); // parts.icon / parts.wordmark are Buffers
```

Also exported: `decodePng`, `encodePng`, `rasterizeSvg`, `inputKind`, and
`REASON_TEXT` (a plain-English sentence for each failure reason).

SVGs are rasterised for the analysis with [resvg](https://github.com/thx/resvg-js);
PNGs are decoded with [pngjs](https://github.com/pngjs/pngjs). The splitting
itself is [`@wingbackcloud/logo-splitter`](https://www.npmjs.com/package/@wingbackcloud/logo-splitter).

## License

MIT
