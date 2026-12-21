/**
 * Browser smoke test for `@wingbackcloud/logo-splitter/browser`.
 *
 * The unit tests run in Node, which has no canvas, no createImageBitmap and no
 * SVG renderer, so the browser entry point would otherwise be untested. This
 * script serves the built package, opens it in Chromium, Firefox and WebKit,
 * splits a generated PNG and a generated SVG with `splitFile`, and checks the
 * parts. Remove it and a browser-only regression (an option Safari does not
 * support, a canvas call that taints) ships unnoticed.
 *
 * Usage: pnpm build && node test-browser/smoke.mjs [chromium|firefox|webkit…]
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const types = { ".js": "text/javascript", ".html": "text/html", ".map": "application/json" };

const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (path === "/") {
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<!doctype html><title>smoke</title>");
    return;
  }
  if (!path.startsWith("/dist/")) {
    res.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

/** Runs inside the page: builds both fixtures, splits them, reports what came out. */
async function inPage() {
  const lib = await import("/dist/browser.js");

  // Fixture: a circle icon on the left, eight letter bars on the right.
  let bars = "";
  for (let k = 0; k < 8; k++)
    bars += `<rect x="${470 + k * 50}" y="220" width="30" height="120" fill="#111"/>`;
  const svgText =
    `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="420">` +
    `<circle cx="160" cy="210" r="150" fill="#c00"/>${bars}</svg>`;
  const svgFile = new Blob([svgText], { type: "image/svg+xml" });

  // The same drawing as a 2× PNG, via the library's own rasteriser and encoder.
  const raster = await lib.rasterizeSvg(svgText, 1800, 840);
  const pngFile = await lib.encodePng(raster);

  async function measure(blob) {
    const img = await lib.decodeImage(blob).catch(async () => {
      const text = await blob.text();
      const size = lib.svgSize(text);
      return lib.rasterizeSvg(text, Math.round(size.width), Math.round(size.height));
    });
    let minX = Infinity,
      maxX = -1,
      minY = Infinity,
      maxY = -1;
    for (let y = 0; y < img.height; y++)
      for (let x = 0; x < img.width; x++)
        if (img.data[(y * img.width + x) * 4 + 3] >= 16) {
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
    return { width: img.width, height: img.height, aspect: (maxX - minX + 1) / (maxY - minY + 1) };
  }

  const out = {};
  for (const [name, file] of [
    ["svg", svgFile],
    ["png", pngFile],
  ]) {
    const split = await lib.splitFile(file);
    out[name] = {
      status: split.result.status,
      layout: split.result.layout,
      kind: split.kind,
      icon: split.parts && { type: split.parts.icon.type, ...(await measure(split.parts.icon)) },
      wordmark: split.parts && {
        type: split.parts.wordmark.type,
        ...(await measure(split.parts.wordmark)),
      },
    };
  }
  const opaque = await lib.encodePng({
    data: new Uint8ClampedArray(40 * 20 * 4).fill(255),
    width: 40,
    height: 20,
  });
  out.opaque = (await lib.splitFile(opaque)).result;
  return out;
}

const engines = { chromium, firefox, webkit };
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(engines);
let failures = 0;
const check = (engine, ok, label, detail) => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${engine}: ${label}${ok ? "" : ` (${JSON.stringify(detail)})`}`);
};

try {
  for (const name of wanted) {
    const browser = await engines[name].launch();
    try {
      const page = await browser.newPage();
      await page.goto(origin);
      const r = await page.evaluate(inPage);
      for (const kind of ["svg", "png"]) {
        const s = r[kind];
        check(
          name,
          s.status === "split" && s.layout === "icon_left",
          `${kind} splits, icon left`,
          s,
        );
        check(
          name,
          s.icon?.type === `image/${kind === "svg" ? "svg+xml" : "png"}`,
          `${kind} parts are ${kind}`,
          s.icon,
        );
        check(
          name,
          Math.abs((s.icon?.aspect ?? 0) - 1) < 0.05,
          `${kind} icon is the whole circle`,
          s.icon,
        );
        // 8 bars × 30 + 7 gaps × 20 = 380 wide, 120 tall.
        check(
          name,
          Math.abs((s.wordmark?.aspect ?? 0) - 380 / 120) < 0.1,
          `${kind} wordmark has every letter`,
          s.wordmark,
        );
      }
      check(name, r.png.icon?.width > 600, "png icon is cut at full resolution", r.png.icon);
      check(
        name,
        r.opaque.reason === "NO_ALPHA",
        "an opaque image is refused with NO_ALPHA",
        r.opaque,
      );
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
process.exit(failures ? 1 : 0);
