/**
 * The splitting engine: find the icon and the wordmark in a logo bitmap.
 *
 * Pure and deterministic. No machine learning, no network, no DOM, no Node
 * APIs: the same pixels always give the same answer, in every runtime. It
 * works on an already-decoded RGBA buffer; decoding files and rasterising
 * SVGs is the job of the `/browser` entry point or the CLI.
 *
 * The method, in order (docs/ALGORITHM.md has the long version):
 *  1. Alpha gate: without a transparent pixel there is no way to tell the
 *     logo from its background, so the image is refused (`NO_ALPHA`).
 *  2. Connected components: every separate shape, split into signal and
 *     noise by area.
 *  3. Grouping: shapes that sit close together horizontally form a group.
 *     A single group is tried once more as a vertical stack (icon on top), then
 *     as a tall shape fused onto one end of a row of letters.
 *  4. Classification: each group is scored as icon and as wordmark by a fixed,
 *     documented weighting of simple features.
 *  5. Exactly one confident icon and one confident wordmark is a split.
 *     Anything else fails with the most specific reason, never with a guess.
 */
import {
  ALPHA_THRESHOLD,
  CLUSTER_GAP_FACTOR,
  CROP_PADDING_FRACTION,
  ICON_ASPECT_MAX,
  ICON_ASPECT_MIN,
  ICON_OUTLIER_HEIGHT_FACTOR,
  NOISE_AREA_FRACTION,
  SPLIT_CONFIDENCE_MIN,
  WORDMARK_BODY_HEIGHT_FRACTION,
  WORDMARK_HEIGHT_VAR_MAX,
  WORDMARK_MIN_COMPONENTS,
} from "./constants.js";
import type { Box, Layout, LogoPart, RelBox, RgbaImage, SplitResult } from "./types.js";

/* -------------------------------------------------------------------------- */
/*  Small helpers                                                              */
/* -------------------------------------------------------------------------- */

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function stdev(values: number[]): number {
  if (values.length === 0) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) * (b - mean), 0) / values.length;
  return Math.sqrt(variance);
}

/** True when at least one pixel is transparent, i.e. the alpha channel is really used. */
export function hasTransparency(img: RgbaImage): boolean {
  const { data, width, height } = img;
  const n = width * height;
  for (let i = 0; i < n; i++) {
    if (data[i * 4 + 3]! < ALPHA_THRESHOLD) return true;
  }
  return false;
}

/* -------------------------------------------------------------------------- */
/*  Connected components (8-neighbourhood)                                     */
/* -------------------------------------------------------------------------- */

interface Component {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** Number of occupied pixels. */
  area: number;
}

const componentBox = (c: Component): Box => ({
  x: c.minX,
  y: c.minY,
  w: c.maxX - c.minX + 1,
  h: c.maxY - c.minY + 1,
});

const heightOf = (c: Component): number => c.maxY - c.minY + 1;

function labelComponents(img: RgbaImage): Component[] {
  const { data, width, height } = img;
  const occupied = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    occupied[i] = data[i * 4 + 3]! >= ALPHA_THRESHOLD ? 1 : 0;
  }

  const seen = new Uint8Array(width * height);
  const components: Component[] = [];
  // An explicit stack instead of recursion: a large solid icon would overflow the call stack.
  const stack: number[] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      if (!occupied[start] || seen[start]) continue;
      stack.length = 0;
      stack.push(start);
      seen[start] = 1;
      let minX = x;
      let minY = y;
      let maxX = x;
      let maxY = y;
      let area = 0;
      while (stack.length) {
        const idx = stack.pop() as number;
        const px = idx % width;
        const py = (idx - px) / width;
        area++;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = py + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = px + dx;
            if (nx < 0 || nx >= width) continue;
            const nIdx = ny * width + nx;
            if (occupied[nIdx] && !seen[nIdx]) {
              seen[nIdx] = 1;
              stack.push(nIdx);
            }
          }
        }
      }
      components.push({ minX, minY, maxX, maxY, area });
    }
  }
  return components;
}

/* -------------------------------------------------------------------------- */
/*  Grouping                                                                   */
/* -------------------------------------------------------------------------- */

interface Cluster {
  components: Component[];
  /** Bounding box of all the cluster's components. */
  box: Box;
}

/** Horizontal gap between two boxes, or 0 when they overlap on the x axis. */
function horizontalGap(a: Component, b: Component): number {
  if (a.maxX < b.minX) return b.minX - a.maxX;
  if (b.maxX < a.minX) return a.minX - b.maxX;
  return 0;
}

function aggregateBox(components: Component[]): Box {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of components) {
    if (c.minX < minX) minX = c.minX;
    if (c.minY < minY) minY = c.minY;
    if (c.maxX > maxX) maxX = c.maxX;
    if (c.maxY > maxY) maxY = c.maxY;
  }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * Union-find grouping: two shapes share a group when the horizontal gap
 * between their boxes is below CLUSTER_GAP_FACTOR × the median shape height.
 * Groups come back sorted left to right.
 */
function clusterComponents(components: Component[], medianHeight: number): Cluster[] {
  const n = components.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
  };

  const threshold = CLUSTER_GAP_FACTOR * medianHeight;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (horizontalGap(components[i]!, components[j]!) < threshold) union(i, j);
    }
  }

  const groups = new Map<number, Component[]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    const group = groups.get(root);
    if (group) group.push(components[i]!);
    else groups.set(root, [components[i]!]);
  }

  return [...groups.values()]
    .map((members) => ({ components: members, box: aggregateBox(members) }))
    .sort((a, b) => a.box.x - b.box.x);
}

/**
 * Horizontal grouping cannot separate an icon stacked above a wordmark,
 * because both share the same x range. When everything ended up in one group,
 * look for exactly one clear horizontal seam (a vertical gap larger than
 * CLUSTER_GAP_FACTOR × the median height) and split there. No seam means the
 * parts are really merged; two or more seams are ambiguous, so neither splits.
 */
function verticalSplit(cluster: Cluster, medianHeight: number): [Cluster, Cluster] | null {
  const sorted = [...cluster.components].sort((a, b) => a.minY - b.minY);
  const threshold = CLUSTER_GAP_FACTOR * medianHeight;
  const seams: number[] = [];
  let runningBottom = sorted[0]!.maxY;
  for (let i = 1; i < sorted.length; i++) {
    const c = sorted[i]!;
    if (c.minY - runningBottom > threshold) seams.push(i);
    if (c.maxY > runningBottom) runningBottom = c.maxY;
  }
  if (seams.length !== 1) return null;
  const top = sorted.slice(0, seams[0]!);
  const bottom = sorted.slice(seams[0]!);
  return [
    { components: top, box: aggregateBox(top) },
    { components: bottom, box: aggregateBox(bottom) },
  ];
}

/**
 * A tall icon placed snugly against its wordmark lands in the same group,
 * because the gap is below the grouping threshold. This is a very common
 * layout. When one group holds a clearly taller shape at its left or right
 * end, separated from the rest by a real gap, peel it off as the icon. A tall
 * letter in the middle, an overlapping icon or no outlier at all returns null,
 * so unclear logos still fail honestly.
 */
function horizontalIconSplit(cluster: Cluster): [Cluster, Cluster] | null {
  const members = cluster.components;
  if (members.length < 3) return null; // an icon plus at least two letters

  let candidate = members[0]!;
  for (const c of members) if (heightOf(c) > heightOf(candidate)) candidate = c;
  const rest = members.filter((c) => c !== candidate);
  if (rest.length < 2) return null;

  // It must be a clear height outlier compared with the remaining shapes…
  const medianRest = median(rest.map(heightOf)) || 1;
  if (heightOf(candidate) < ICON_OUTLIER_HEIGHT_FACTOR * medianRest) return null;

  // …sit at the left or right end of the group…
  const minX = Math.min(...members.map((c) => c.minX));
  const maxX = Math.max(...members.map((c) => c.maxX));
  if (candidate.minX !== minX && candidate.maxX !== maxX) return null;

  // …and be separated from the lettering by a real horizontal gap.
  const restBox = aggregateBox(rest);
  const restAsComponent: Component = {
    minX: restBox.x,
    minY: restBox.y,
    maxX: restBox.x + restBox.w - 1,
    maxY: restBox.y + restBox.h - 1,
    area: 0,
  };
  if (horizontalGap(candidate, restAsComponent) <= 0) return null;

  return [
    { components: [candidate], box: aggregateBox([candidate]) },
    { components: rest, box: restBox },
  ].sort((a, b) => a.box.x - b.box.x) as [Cluster, Cluster];
}

/* -------------------------------------------------------------------------- */
/*  Classification (fixed, documented weights)                                 */
/* -------------------------------------------------------------------------- */

interface ClusterFeatures {
  componentCount: number;
  /** Occupied pixels divided by the box area. */
  fillRatio: number;
  /** Box width divided by height. */
  aspect: number;
  /** stdev(letter heights) / median height. */
  heightVarRel: number;
  /** stdev(letter bottoms) / median height. */
  baselineVarRel: number;
}

function clusterFeatures(cluster: Cluster, medianHeight: number): ClusterFeatures {
  // Measure height and baseline evenness on the letter bodies only: drop the
  // diacritics that are much shorter than the group's median, so an i-dot
  // cannot pass for a stunted letter.
  const localMedian = median(cluster.components.map(heightOf)) || 1;
  const bodies = cluster.components.filter(
    (c) => heightOf(c) >= WORDMARK_BODY_HEIGHT_FRACTION * localMedian,
  );
  const measured = bodies.length >= 2 ? bodies : cluster.components;
  const areaSum = cluster.components.reduce((a, c) => a + c.area, 0);
  const boxArea = cluster.box.w * cluster.box.h;
  const med = medianHeight || 1;
  return {
    componentCount: cluster.components.length,
    fillRatio: boxArea > 0 ? areaSum / boxArea : 0,
    aspect: cluster.box.h > 0 ? cluster.box.w / cluster.box.h : 0,
    heightVarRel: stdev(measured.map(heightOf)) / med,
    baselineVarRel: stdev(measured.map((c) => c.maxY)) / med,
  };
}

/**
 * Wordmark confidence, a weighted sum of four scores:
 * 0.35 number of shapes (three or more scores 1), 0.25 even letter heights,
 * 0.15 a shared baseline, 0.25 wideness (box clearly wider than tall).
 */
function wordmarkConfidence(f: ClusterFeatures): number {
  const countScore = clamp01((f.componentCount - 1) / (WORDMARK_MIN_COMPONENTS - 1));
  const heightEvenness = clamp01(1 - f.heightVarRel / WORDMARK_HEIGHT_VAR_MAX);
  const baselineEvenness = clamp01(1 - f.baselineVarRel / WORDMARK_HEIGHT_VAR_MAX);
  const wideness = clamp01((f.aspect - 1) / 2); // aspect 3 or more scores 1, 1 or less scores 0
  return 0.35 * countScore + 0.25 * heightEvenness + 0.15 * baselineEvenness + 0.25 * wideness;
}

/**
 * Icon confidence, a weighted sum of two scores:
 * 0.5 compactness (at most two shapes, or one dense blob),
 * 0.5 an aspect ratio inside [ICON_ASPECT_MIN, ICON_ASPECT_MAX].
 */
function iconConfidence(f: ClusterFeatures): number {
  const fewShapes = f.componentCount <= 2 ? 1 : 0;
  const density = clamp01((f.fillRatio - 0.3) / 0.4); // fill 0.7 or more scores 1
  const compactness = Math.max(fewShapes, density);

  let aspectFit: number;
  if (f.aspect >= ICON_ASPECT_MIN && f.aspect <= ICON_ASPECT_MAX) aspectFit = 1;
  else if (f.aspect < ICON_ASPECT_MIN) aspectFit = clamp01(f.aspect / ICON_ASPECT_MIN);
  else aspectFit = clamp01(ICON_ASPECT_MAX / f.aspect);

  return 0.5 * compactness + 0.5 * aspectFit;
}

interface ClassifiedCluster {
  cluster: Cluster;
  kind: "icon" | "wordmark";
  confidence: number;
}

/* -------------------------------------------------------------------------- */
/*  Crop boxes                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * The crop box of a group: take back the noise shapes that belong to it
 * (inside its x span and within half a median height above or below, which is
 * where i-dots, umlauts and ® marks sit), add CROP_PADDING_FRACTION per side
 * and clamp to the image.
 */
function cropBox(cluster: Cluster, noise: Component[], img: RgbaImage, medianHeight: number): Box {
  let box = { ...cluster.box };
  const verticalSlack = 0.5 * medianHeight;
  for (const nz of noise) {
    const cx = (nz.minX + nz.maxX) / 2;
    const cy = (nz.minY + nz.maxY) / 2;
    const insideX = cx >= box.x && cx <= box.x + box.w;
    const insideY = cy >= box.y - verticalSlack && cy <= box.y + box.h + verticalSlack;
    if (insideX && insideY) {
      const nb = componentBox(nz);
      const x0 = Math.min(box.x, nb.x);
      const y0 = Math.min(box.y, nb.y);
      const x1 = Math.max(box.x + box.w, nb.x + nb.w);
      const y1 = Math.max(box.y + box.h, nb.y + nb.h);
      box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
  }
  const padX = box.w * CROP_PADDING_FRACTION;
  const padY = box.h * CROP_PADDING_FRACTION;
  const x0 = Math.max(0, Math.floor(box.x - padX));
  const y0 = Math.max(0, Math.floor(box.y - padY));
  const x1 = Math.min(img.width, Math.ceil(box.x + box.w + padX));
  const y1 = Math.min(img.height, Math.ceil(box.y + box.h + padY));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

const relativeTo = (box: Box, img: RgbaImage): RelBox => ({
  x: box.x / img.width,
  y: box.y / img.height,
  w: box.w / img.width,
  h: box.h / img.height,
});

/**
 * Where the icon sits. Clearly above the wordmark with horizontal overlap is
 * `icon_top`; otherwise left or right by the order of the horizontal centres.
 */
function decideLayout(icon: Box, wordmark: Box): Layout {
  const dx = icon.x + icon.w / 2 - (wordmark.x + wordmark.w / 2);
  const dy = icon.y + icon.h / 2 - (wordmark.y + wordmark.h / 2);
  const overlapX =
    Math.min(icon.x + icon.w, wordmark.x + wordmark.w) - Math.max(icon.x, wordmark.x);
  const stacked = Math.abs(dy) > Math.abs(dx) && overlapX > 0;
  if (stacked && dy < 0) return "icon_top";
  return dx < 0 ? "icon_left" : "icon_right";
}

/* -------------------------------------------------------------------------- */
/*  Entry point                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Finds the icon and the wordmark in a logo with a transparent background.
 *
 * Run it on a raster whose longer edge is about ANALYSIS_LONG_EDGE pixels
 * (see `prepareForAnalysis`): the thresholds are relative, but the connected
 * component pass is linear in the pixel count, so a 6000 px original is slow
 * for no gain. The returned `relBox` values then apply to the original at any
 * resolution, with `cropImage` or `cropSvg`.
 *
 * @param img The decoded logo, RGBA.
 * @returns `{ status: "split", icon, wordmark, layout }`, or
 *   `{ status: "not_splittable", reason }` when there is not exactly one
 *   confident icon and one confident wordmark. Never throws for image reasons.
 */
export function splitLogo(img: RgbaImage): SplitResult {
  // (1) Alpha gate.
  if (!hasTransparency(img)) return { status: "not_splittable", reason: "NO_ALPHA" };

  // (2) Shapes, divided into signal and noise by area.
  const all = labelComponents(img);
  const noiseArea = NOISE_AREA_FRACTION * img.width * img.height;
  const signal = all.filter((c) => c.area >= noiseArea);
  const noise = all.filter((c) => c.area < noiseArea);
  if (signal.length === 0) return { status: "not_splittable", reason: "AMBIGUOUS" };

  // (3) Groups. One group may still be a stacked logo or an icon fused onto its lettering.
  const medianHeight = median(signal.map(heightOf));
  let clusters = clusterComponents(signal, medianHeight);
  if (clusters.length === 1) {
    const split = verticalSplit(clusters[0]!, medianHeight) ?? horizontalIconSplit(clusters[0]!);
    if (split) clusters = split;
  }

  // (4) Classification: each group takes the kind it matches best.
  const classified: ClassifiedCluster[] = clusters.map((cluster) => {
    const f = clusterFeatures(cluster, medianHeight);
    const wc = wordmarkConfidence(f);
    const ic = iconConfidence(f);
    return ic >= wc
      ? { cluster, kind: "icon", confidence: ic }
      : { cluster, kind: "wordmark", confidence: wc };
  });
  const icons = classified.filter((c) => c.kind === "icon" && c.confidence >= SPLIT_CONFIDENCE_MIN);
  const wordmarks = classified.filter(
    (c) => c.kind === "wordmark" && c.confidence >= SPLIT_CONFIDENCE_MIN,
  );

  // (5) A split needs exactly one confident part of each kind.
  if (icons.length === 1 && wordmarks.length === 1) {
    const ic = icons[0]!;
    const wm = wordmarks[0]!;
    const iconBox = cropBox(ic.cluster, noise, img, medianHeight);
    const wordmarkBox = cropBox(wm.cluster, noise, img, medianHeight);
    const icon: LogoPart = {
      box: iconBox,
      relBox: relativeTo(iconBox, img),
      confidence: ic.confidence,
    };
    const wordmark: LogoPart = {
      box: wordmarkBox,
      relBox: relativeTo(wordmarkBox, img),
      confidence: wm.confidence,
    };
    return {
      status: "split",
      icon,
      wordmark,
      layout: decideLayout(ic.cluster.box, wm.cluster.box),
    };
  }

  // (6) Fail honestly, with the most specific reason.
  const hasIcon = icons.length > 0;
  const hasWordmark = wordmarks.length > 0;
  if (clusters.length === 1) {
    // A tall shape among several short ones is an icon fused onto lettering
    // that could not be separated. Otherwise one confident blob names its kind.
    const heights = clusters[0]!.components.map(heightOf);
    const fused =
      heights.length >= WORDMARK_MIN_COMPONENTS &&
      Math.max(...heights) > ICON_OUTLIER_HEIGHT_FACTOR * (median(heights) || 1);
    if (fused) return { status: "not_splittable", reason: "SINGLE_CLUSTER" };
    if (hasWordmark && !hasIcon) return { status: "not_splittable", reason: "WORDMARK_ONLY" };
    if (hasIcon && !hasWordmark) return { status: "not_splittable", reason: "ICON_ONLY" };
    return { status: "not_splittable", reason: "SINGLE_CLUSTER" };
  }
  if (hasWordmark && !hasIcon) return { status: "not_splittable", reason: "WORDMARK_ONLY" };
  if (hasIcon && !hasWordmark) return { status: "not_splittable", reason: "ICON_ONLY" };
  return { status: "not_splittable", reason: "AMBIGUOUS" };
}
