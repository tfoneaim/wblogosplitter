/**
 * Lossless SVG handling, as plain string work (no DOM, no parser dependency).
 *
 * An SVG is never redrawn or traced. The splitter rasterises it once for the
 * analysis, then each part is written as a new SVG that contains the whole
 * original and shows only the part's window, through `viewBox`. The vector
 * data, gradients, fonts and colours stay exactly as they were.
 *
 * Every function here uses one coordinate model: the original is placed in a
 * `width × height` box given by {@link svgSize}. `renderableSvg` draws that box
 * for analysis, and `cropSvg` windows into the same box, so a relative crop box
 * found on the raster lands on the same spot in the vector.
 */
import type { RelBox } from "./types.js";

/** Size an SVG renders at when it states none (the CSS default for replaced elements). */
const DEFAULT_SVG_SIZE = { width: 300, height: 150 } as const;

/** The opening `<svg …>` tag of the document, or null when there is none. */
function rootTag(svg: string): string | null {
  const match = /<svg\b[^>]*>/i.exec(svg);
  return match ? match[0] : null;
}

/** A root attribute's value; the leading space keeps `stroke-width` from matching `width`. */
function attribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
  if (!match) return null;
  return (match[2] ?? match[3] ?? "").trim();
}

/** A length in user units or px; null for %, em, mm and other units the size cannot come from. */
function absoluteLength(value: string | null): number | null {
  if (value === null) return null;
  const match = /^([0-9]*\.?[0-9]+(?:e[-+]?[0-9]+)?)(px)?$/i.exec(value);
  if (!match) return null;
  const n = Number(match[1]);
  return n > 0 && Number.isFinite(n) ? n : null;
}

function viewBoxSize(tag: string): { width: number; height: number } | null {
  const value = attribute(tag, "viewBox");
  if (!value) return null;
  const parts = value.split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [, , w, h] = parts as [number, number, number, number];
  return w > 0 && h > 0 ? { width: w, height: h } : null;
}

/**
 * The intrinsic size of an SVG: its `width` and `height` when both are
 * absolute, one of them plus the `viewBox` aspect ratio, the `viewBox` size,
 * or 300 × 150 as browsers do.
 *
 * @param svg The SVG document as text.
 * @returns The size in pixels the rest of this module places the original in.
 * @throws When the text contains no `<svg>` element.
 */
export function svgSize(svg: string): { width: number; height: number } {
  const tag = rootTag(svg);
  if (!tag) throw new Error("svgSize: no <svg> element found");
  const width = absoluteLength(attribute(tag, "width"));
  const height = absoluteLength(attribute(tag, "height"));
  const vb = viewBoxSize(tag);
  if (width && height) return { width, height };
  if (width && vb) return { width, height: (width * vb.height) / vb.width };
  if (height && vb) return { width: (height * vb.width) / vb.height, height };
  if (vb) return vb;
  return { ...DEFAULT_SVG_SIZE };
}

const DOCTYPE = /<!DOCTYPE[^>[]*(\[[^\]]*\])?[^>]*>\s*/i;
const ENTITY = /<!ENTITY\s+([A-Za-z_][\w.-]*)\s+("([^"]*)"|'([^']*)')\s*>/g;

/**
 * Removes the XML declaration and doctype, so the document can be nested
 * inside another `<svg>`.
 *
 * Adobe Illustrator declares entities in the doctype (`<!ENTITY ns_svg
 * "http://www.w3.org/2000/svg">`) and uses them in the markup
 * (`xmlns="&ns_svg;"`). Without the doctype those references would be
 * undefined and the SVG would not parse, so every general entity the doctype
 * declares is written out in place first.
 */
function nestable(svg: string): string {
  let doc = svg.replace(/^﻿/, "").replace(/^\s*<\?xml[^>]*\?>\s*/i, "");
  const doctype = DOCTYPE.exec(doc);
  if (!doctype) return doc;
  doc = doc.replace(DOCTYPE, "");
  for (const [, name, , double, single] of doctype[0].matchAll(ENTITY)) {
    doc = doc.split(`&${name};`).join(double ?? single ?? "");
  }
  return doc;
}

/** Keeps generated attribute values short without losing visible precision. */
const num = (n: number): string => String(Math.round(n * 1000) / 1000);

/**
 * The original, ready to nest, with an explicit `width × height` on its root
 * element. Only those two attributes change; the vector content is untouched.
 * An explicit size matters because a nested `<svg>` without one would fill
 * its parent's viewBox instead of keeping its own size.
 *
 * An earlier version wrapped the original in an extra `<svg x y width height>`
 * instead. resvg (and so the CLI) clipped such double nesting wrongly once a
 * crop window was offset, so the result is now kept to a single nesting level.
 */
function placed(svg: string, width: number, height: number): string {
  const doc = nestable(svg);
  const tag = rootTag(doc);
  if (!tag) throw new Error("no <svg> element found");
  const sized = tag
    .replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, "")
    .replace(/^<svg\b/i, `<svg width="${num(width)}" height="${num(height)}"`);
  return doc.replace(tag, sized);
}

/**
 * The SVG drawn at an exact pixel size, ready to rasterise for analysis. A
 * browser `<img>` or a Node rasteriser renders the result at precisely
 * `pixelWidth × pixelHeight`, whatever width, height or viewBox the original
 * declares.
 *
 * @param svg The original SVG text.
 * @param pixelWidth Width of the raster to produce.
 * @param pixelHeight Height of the raster to produce.
 */
export function renderableSvg(svg: string, pixelWidth: number, pixelHeight: number): string {
  const { width, height } = svgSize(svg);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(pixelWidth)}" height="${num(pixelHeight)}" ` +
    `viewBox="0 0 ${num(width)} ${num(height)}" preserveAspectRatio="none">${placed(svg, width, height)}</svg>`
  );
}

/**
 * The raster size to analyse an SVG at: the longer edge becomes `longEdge`
 * pixels, the shorter keeps the aspect ratio. SVGs are scaled up as well as
 * down, because a small declared size says nothing about its detail.
 */
export function analysisSize(svg: string, longEdge: number): { width: number; height: number } {
  const { width, height } = svgSize(svg);
  const scale = longEdge / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Cuts a part out of an SVG without touching its vector data. The result is
 * a new SVG document that contains the whole original and shows only the
 * part, through its `viewBox`.
 *
 * Note: the shapes outside the window are still in the file, only hidden. A
 * browser or an `<img>` shows just the part; a vector editor that ignores the
 * viewBox shows them outside the artboard.
 *
 * @param svg The original SVG text.
 * @param rel The part's `relBox` from a split result.
 * @returns The part as standalone SVG text.
 */
export function cropSvg(svg: string, rel: RelBox): string {
  const { width, height } = svgSize(svg);
  const x = rel.x * width;
  const y = rel.y * height;
  const w = rel.w * width;
  const h = rel.h * height;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(w)}" height="${num(h)}" ` +
    `viewBox="${num(x)} ${num(y)} ${num(w)} ${num(h)}">${placed(svg, width, height)}</svg>`
  );
}
