import { describe, expect, it } from "vitest";
import { splitLogo, SPLIT_CONFIDENCE_MIN } from "../src/index.js";
import {
  blank,
  fillCircle,
  fillRect,
  iconLeftWordmarkRight,
  letterRow,
  opaqueBlank,
} from "./fixtures.js";

describe("splitLogo", () => {
  it("splits an icon on the left from a wordmark on the right with high confidence", () => {
    const r = splitLogo(iconLeftWordmarkRight());
    expect(r.status).toBe("split");
    if (r.status !== "split") return;
    expect(r.layout).toBe("icon_left");
    expect(r.icon.confidence).toBeGreaterThanOrEqual(SPLIT_CONFIDENCE_MIN);
    expect(r.wordmark.confidence).toBeGreaterThanOrEqual(SPLIT_CONFIDENCE_MIN);
    expect(r.icon.box.x).toBeLessThan(r.wordmark.box.x);
  });

  it("detects icon_right when mirrored", () => {
    const img = blank(900, 420);
    letterRow(img, 60, 340, 8);
    fillCircle(img, 740, 210, 150);
    const r = splitLogo(img);
    expect(r.status).toBe("split");
    if (r.status !== "split") return;
    expect(r.layout).toBe("icon_right");
  });

  it("detects icon_top when the icon sits above the wordmark", () => {
    const img = blank(600, 700);
    fillCircle(img, 300, 160, 140);
    letterRow(img, 180, 640, 8);
    const r = splitLogo(img);
    expect(r.status).toBe("split");
    if (r.status !== "split") return;
    expect(r.layout).toBe("icon_top");
    expect(r.icon.box.y).toBeLessThan(r.wordmark.box.y);
  });

  it("peels a tall icon off a wordmark it sits close to", () => {
    // Gap 40 px is below 0.6 × the median height, so both land in one group first.
    const img = blank(800, 400);
    fillRect(img, 20, 40, 160, 320);
    letterRow(img, 220, 300, 8, 30, 100, 20);
    const r = splitLogo(img);
    expect(r.status).toBe("split");
    if (r.status !== "split") return;
    expect(r.layout).toBe("icon_left");
    expect(r.icon.box.x + r.icon.box.w).toBeLessThanOrEqual(r.wordmark.box.x + 5);
  });

  it("returns WORDMARK_ONLY for a lone row of letters", () => {
    const img = blank(900, 300);
    letterRow(img, 60, 260, 8);
    expect(splitLogo(img)).toEqual({ status: "not_splittable", reason: "WORDMARK_ONLY" });
  });

  it("returns ICON_ONLY for a lone circle", () => {
    const img = blank(500, 500);
    fillCircle(img, 250, 250, 180);
    expect(splitLogo(img)).toEqual({ status: "not_splittable", reason: "ICON_ONLY" });
  });

  it("refuses when icon and wordmark overlap", () => {
    const img = blank(700, 500);
    fillCircle(img, 260, 250, 150);
    letterRow(img, 240, 320, 8);
    const r = splitLogo(img);
    // The exact label is a diagnostic detail; the contract is that it does not split.
    expect(r.status).toBe("not_splittable");
    if (r.status !== "not_splittable") return;
    expect(["SINGLE_CLUSTER", "ICON_ONLY"]).toContain(r.reason);
  });

  it("refuses images without transparency (NO_ALPHA)", () => {
    const img = opaqueBlank(400, 200);
    fillRect(img, 20, 20, 80, 80, [0, 0, 0]);
    expect(splitLogo(img)).toEqual({ status: "not_splittable", reason: "NO_ALPHA" });
  });

  it("returns AMBIGUOUS for an empty transparent image", () => {
    expect(splitLogo(blank(200, 100))).toEqual({ status: "not_splittable", reason: "AMBIGUOUS" });
  });

  it("takes i-dots back into the wordmark crop", () => {
    const img = iconLeftWordmarkRight();
    // Two tiny dots above the letters (letter tops are at y = 220), below the noise threshold.
    fillRect(img, 480, 190, 6, 6);
    fillRect(img, 530, 190, 6, 6);
    const r = splitLogo(img);
    expect(r.status).toBe("split");
    if (r.status !== "split") return;
    expect(r.wordmark.box.y).toBeLessThanOrEqual(190);
  });

  it("returns relative boxes that match the pixel boxes", () => {
    const r = splitLogo(iconLeftWordmarkRight());
    expect(r.status).toBe("split");
    if (r.status !== "split") return;
    expect(r.icon.relBox.x).toBeCloseTo(r.icon.box.x / 900, 6);
    expect(r.icon.relBox.h).toBeCloseTo(r.icon.box.h / 420, 6);
    expect(r.wordmark.relBox.w).toBeCloseTo(r.wordmark.box.w / 900, 6);
  });

  it("keeps crop boxes inside the image", () => {
    const img = blank(600, 300);
    fillCircle(img, 150, 150, 149); // touches the top and bottom edges, so padding must clamp
    letterRow(img, 340, 180, 6, 30, 60, 15);
    const r = splitLogo(img);
    expect(r.status).toBe("split");
    if (r.status !== "split") return;
    for (const part of [r.icon, r.wordmark]) {
      expect(part.box.x).toBeGreaterThanOrEqual(0);
      expect(part.box.y).toBeGreaterThanOrEqual(0);
      expect(part.box.x + part.box.w).toBeLessThanOrEqual(600);
      expect(part.box.y + part.box.h).toBeLessThanOrEqual(300);
    }
  });

  it("is deterministic", () => {
    expect(splitLogo(iconLeftWordmarkRight())).toEqual(splitLogo(iconLeftWordmarkRight()));
  });
});
