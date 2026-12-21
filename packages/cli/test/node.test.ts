import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Resvg } from "@resvg/resvg-js";
import { decodePng, encodePng, inputKind, splitBuffer, splitPath } from "../src/node.js";
import {
  blank,
  contentBox,
  fillCircle,
  iconLeftWordmarkRight,
  letterRow,
} from "../../logo-splitter/test/fixtures.js";

const run = promisify(execFile);
const CLI = fileURLToPath(new URL("../dist/cli.js", import.meta.url));

/** The standard fixture as vector: a circle on the left, eight bars on the right. */
function fixtureSvg(): string {
  let bars = "";
  for (let k = 0; k < 8; k++) {
    bars += `<rect x="${470 + k * 50}" y="220" width="30" height="120" fill="#111"/>`;
  }
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="420" viewBox="0 0 900 420">` +
    `<circle cx="160" cy="210" r="150" fill="#c00"/>${bars}</svg>`
  );
}

/** Renders a produced SVG file as it is, the way any program opening it would. */
function renderPart(svg: string) {
  const rendered = new Resvg(svg, { fitTo: { mode: "original" } }).render();
  return { data: rendered.pixels, width: rendered.width, height: rendered.height };
}

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "logo-splitter-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("inputKind", () => {
  it("recognises files by extension or content", () => {
    expect(inputKind("a.SVG", new Uint8Array())).toBe("svg");
    expect(inputKind("a.png", new Uint8Array())).toBe("png");
    expect(inputKind("a", encodePng(blank(2, 2)))).toBe("png");
    expect(inputKind("a", Buffer.from("<svg/>"))).toBe("svg");
    expect(inputKind("a.jpg", Buffer.from([0xff, 0xd8, 0xff]))).toBeNull();
  });
});

describe("PNG round trip", () => {
  it("decodes what it encodes, alpha included", () => {
    const img = iconLeftWordmarkRight();
    const back = decodePng(encodePng(img));
    expect(back.width).toBe(img.width);
    expect(Array.from(back.data)).toEqual(Array.from(img.data));
  });
});

describe("splitBuffer with SVG", () => {
  it("splits and returns two lossless SVG parts", () => {
    const { result, parts } = splitBuffer(Buffer.from(fixtureSvg()), "svg");
    expect(result.status).toBe("split");
    if (result.status !== "split" || !parts) return;
    expect(result.layout).toBe("icon_left");

    const icon = parts.icon.toString("utf8");
    const wordmark = parts.wordmark.toString("utf8");
    // Lossless: the original vector shapes are carried over as written.
    expect(icon).toContain('<circle cx="160" cy="210" r="150" fill="#c00"/>');

    // Rendered, the icon shows the whole circle and no bar; the wordmark shows every bar.
    const iconPx = renderPart(icon);
    const iconContent = contentBox(iconPx);
    expect(iconContent.w / iconContent.h).toBeGreaterThan(0.95);
    expect(iconContent.w / iconContent.h).toBeLessThan(1.05);
    const wordmarkContent = contentBox(renderPart(wordmark));
    // 8 bars × 30 + 7 gaps × 20 = 380 user units wide, 120 tall.
    expect(wordmarkContent.w / wordmarkContent.h).toBeCloseTo(380 / 120, 1);
  });

  it("renders SVGs with no declared size", () => {
    const svg = fixtureSvg().replace(' width="900" height="420"', "");
    expect(splitBuffer(Buffer.from(svg), "svg").result.status).toBe("split");
  });
});

describe("splitBuffer with PNG", () => {
  it("cuts the parts from the full-resolution original", () => {
    const original = blank(2700, 1260);
    fillCircle(original, 480, 630, 450);
    letterRow(original, 1410, 1020, 8, 90, 360, 60);
    const { result, analysis, parts } = splitBuffer(encodePng(original), "png");
    expect(analysis.width).toBe(1024);
    expect(result.status).toBe("split");
    if (!parts) return;
    expect(contentBox(decodePng(parts.icon)).w).toBe(901);
    expect(contentBox(decodePng(parts.wordmark)).w).toBe(1140);
  });

  it("refuses a logo it cannot split, with a reason", () => {
    const img = blank(900, 300);
    letterRow(img, 60, 260, 8);
    const { result, parts } = splitBuffer(encodePng(img), "png");
    expect(result).toEqual({ status: "not_splittable", reason: "WORDMARK_ONLY" });
    expect(parts).toBeUndefined();
  });
});

describe("a real logo (examples/wingback)", () => {
  const example = fileURLToPath(
    new URL("../../../examples/wingback/wingback.svg", import.meta.url),
  );

  it("splits the Wingback logo into its icon and its wordmark, and the committed parts are current", async () => {
    const bytes = await readFile(example);
    const { result, parts } = splitBuffer(bytes, "svg");
    expect(result.status).toBe("split");
    if (result.status !== "split" || !parts) return;
    expect(result.layout).toBe("icon_left");
    // The committed example output is exactly what the code produces today.
    const committed = (name: string) => readFile(example.replace(".svg", `_${name}.svg`), "utf8");
    expect(parts.icon.toString("utf8")).toBe(await committed("icon"));
    expect(parts.wordmark.toString("utf8")).toBe(await committed("wordmark"));
    // The icon is the narrow "g" mark; the wordmark is the wide lettering.
    const icon = contentBox(renderPart(parts.icon.toString("utf8")));
    const wordmark = contentBox(renderPart(parts.wordmark.toString("utf8")));
    expect(icon.w / icon.h).toBeLessThan(1);
    expect(wordmark.w / wordmark.h).toBeGreaterThan(3);
  });
});

describe("splitPath", () => {
  it("writes <name>_icon and <name>_wordmark next to the input", async () => {
    const input = join(dir, "brand.svg");
    await writeFile(input, fixtureSvg());
    const { written } = await splitPath(input);
    expect(written).toEqual({
      icon: join(dir, "brand_icon.svg"),
      wordmark: join(dir, "brand_wordmark.svg"),
    });
    expect(await readFile(written!.icon, "utf8")).toMatch(/^<svg /);
  });

  it("writes nothing on a dry run", async () => {
    const input = join(dir, "dry.png");
    await writeFile(input, encodePng(iconLeftWordmarkRight()));
    const out = await splitPath(input, { dryRun: true });
    expect(out.result.status).toBe("split");
    expect(out.written).toBeUndefined();
    expect(existsSync(join(dir, "dry_icon.png"))).toBe(false);
  });

  it("rejects a JPG with an explanation", async () => {
    const input = join(dir, "photo.jpg");
    await writeFile(input, Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
    await expect(splitPath(input)).rejects.toThrow(/JPG has no transparency/);
  });
});

// Runs the built command, so `pnpm test` at the root builds first.
describe("the logo-splitter command (built)", () => {
  it("splits a file and exits 0", async () => {
    const input = join(dir, "cmd.png");
    await writeFile(input, encodePng(iconLeftWordmarkRight()));
    const { stdout } = await run("node", [CLI, input, "--out", join(dir, "out")]);
    expect(stdout).toContain("split, icon left");
    expect(existsSync(join(dir, "out", "cmd_icon.png"))).toBe(true);
  });

  it("exits 2 and explains when a file cannot be split", async () => {
    const img = blank(500, 500);
    fillCircle(img, 250, 250, 180);
    const input = join(dir, "circle.png");
    await writeFile(input, encodePng(img));
    const error = await run("node", [CLI, input]).catch((e: { code: number; stdout: string }) => e);
    expect(error).toMatchObject({ code: 2 });
    expect((error as { stdout: string }).stdout).toContain("ICON_ONLY");
  });

  it("prints JSON with --json", async () => {
    const input = join(dir, "json.svg");
    await writeFile(input, fixtureSvg());
    const { stdout } = await run("node", [CLI, "--json", "--dry-run", input]);
    const parsed = JSON.parse(stdout) as Array<{ result: { status: string } }>;
    expect(parsed[0]!.result.status).toBe("split");
  });
});
