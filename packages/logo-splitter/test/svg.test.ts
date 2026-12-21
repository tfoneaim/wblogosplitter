import { describe, expect, it } from "vitest";
import { analysisSize, cropSvg, renderableSvg, svgSize } from "../src/index.js";

describe("svgSize", () => {
  it("uses absolute width and height", () => {
    expect(svgSize('<svg width="400" height="200px" viewBox="0 0 40 20"></svg>')).toEqual({
      width: 400,
      height: 200,
    });
  });

  it("falls back to the viewBox", () => {
    expect(svgSize('<svg viewBox="0 0 120.5 60"></svg>')).toEqual({ width: 120.5, height: 60 });
  });

  it("derives the missing side from the viewBox aspect ratio", () => {
    expect(svgSize('<svg width="300" viewBox="0 0 100 50"></svg>')).toEqual({
      width: 300,
      height: 150,
    });
    expect(svgSize('<svg height="100" viewBox="0,0,400,200"></svg>')).toEqual({
      width: 200,
      height: 100,
    });
  });

  it("ignores relative units and stroke-width", () => {
    expect(
      svgSize('<svg width="100%" stroke-width="3" height="2em" viewBox="0 0 80 40"></svg>'),
    ).toEqual({ width: 80, height: 40 });
  });

  it("defaults to 300 × 150 like browsers", () => {
    expect(svgSize("<svg></svg>")).toEqual({ width: 300, height: 150 });
  });

  it("reads the root after an XML declaration and comments", () => {
    const svg = '<?xml version="1.0"?>\n<!-- made by hand -->\n<svg width="10" height="20"/>';
    expect(svgSize(svg)).toEqual({ width: 10, height: 20 });
  });

  it("throws without an svg element", () => {
    expect(() => svgSize("<html></html>")).toThrow();
  });
});

describe("analysisSize", () => {
  it("scales the longer edge to the target, up or down", () => {
    expect(analysisSize('<svg width="200" height="100"/>', 1024)).toEqual({
      width: 1024,
      height: 512,
    });
    expect(analysisSize('<svg width="4000" height="1000"/>', 1024)).toEqual({
      width: 1024,
      height: 256,
    });
  });
});

describe("cropSvg", () => {
  const original =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="420"><circle cx="160" cy="210" r="150"/></svg>';

  it("windows the original through the viewBox", () => {
    const out = cropSvg(original, { x: 0.1, y: 0.25, w: 0.2, h: 0.5 });
    expect(out).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="180" height="210" /);
    expect(out).toContain('viewBox="90 105 180 210"');
  });

  it("keeps the vector data untouched", () => {
    const out = cropSvg(original, { x: 0, y: 0, w: 0.5, h: 1 });
    expect(out).toContain('<circle cx="160" cy="210" r="150"/>');
  });

  it("drops the XML declaration and doctype so the result is one valid document", () => {
    const out = cropSvg(original, { x: 0, y: 0, w: 1, h: 1 });
    expect(out).not.toContain("<?xml");
    expect(out).not.toContain("<!DOCTYPE");
  });
});

describe("renderableSvg", () => {
  it("draws the original box at the requested pixel size", () => {
    const out = renderableSvg(
      '<svg viewBox="0 0 100 50"><rect width="10" height="10"/></svg>',
      1024,
      512,
    );
    expect(out).toContain('width="1024" height="512" viewBox="0 0 100 50"');
    expect(out).toContain('<svg width="100" height="50" viewBox="0 0 100 50">');
  });

  it("replaces the original's size attributes but keeps stroke-width", () => {
    const out = renderableSvg(
      '<svg width="50%" stroke-width="2" height=\'3em\' viewBox="0 0 10 5"/>',
      20,
      10,
    );
    expect(out).toContain('<svg width="10" height="5" stroke-width="2" viewBox="0 0 10 5"/>');
  });
});

describe("Adobe Illustrator exports", () => {
  const illustrator =
    '<?xml version="1.0" encoding="utf-8"?>\n' +
    '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [\n' +
    '\t<!ENTITY ns_svg "http://www.w3.org/2000/svg">\n' +
    "\t<!ENTITY ns_xlink 'http://www.w3.org/1999/xlink'>\n" +
    "]>\n" +
    '<svg version="1.1" xmlns="&ns_svg;" xmlns:xlink="&ns_xlink;" width="200" height="100"><rect width="10" height="10"/></svg>';

  it("writes the doctype's entities out before removing the doctype", () => {
    const out = cropSvg(illustrator, { x: 0, y: 0, w: 1, h: 1 });
    expect(out).not.toContain("&ns_");
    expect(out).not.toContain("ENTITY");
    expect(out).toContain(
      'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"',
    );
  });

  it("reads the size from the root, not the doctype", () => {
    expect(svgSize(illustrator)).toEqual({ width: 200, height: 100 });
  });
});

describe("cropSvg nesting", () => {
  it("nests the original exactly one level deep", () => {
    const out = cropSvg('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>', {
      x: 0,
      y: 0,
      w: 1,
      h: 1,
    });
    expect(out.match(/<svg\b/g)).toHaveLength(2);
  });
});
