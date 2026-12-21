# Design decisions

Each entry records a choice a reasonable engineer could have made
differently: the context, the options, what was decided and what follows.
Entries are never rewritten; a changed decision gets a new entry that says
which one it replaces.

---

## D-01: MIT licence

**Date:** 2026-12-21 · **Status:** accepted

**Context.** The code is published so developers can use it. The hosted tool
lives on Wingback Cloud.

**Options.** MIT; AGPL-3.0 (others may host it only if they publish all of
their own code); Elastic License 2.0 (source-available, forbids offering it
as a hosted service).

**Decision.** MIT. The most widely accepted licence, no friction for
anyone using the library.

**Consequences.** Anyone may host a copy of the tool. The protection is
practical rather than legal: the web interface is not in this repository
(D-02).

---

## D-02: Library and command line only, no web interface

**Date:** 2026-12-21 · **Status:** accepted

**Context.** The audience of this repository is developers. A ready-made web
page would be the easiest part to copy and host elsewhere.

**Decision.** The repository contains the library, the browser helpers, the
CLI and the docs. The interactive tool is built in Wingback Cloud, which
uses the published package.

**Consequences.** Browser behaviour is still tested here, by the smoke test
(D-09), not by a demo page.

---

## D-03: Two packages: a dependency-free library and a CLI

**Date:** 2026-12-21 · **Status:** accepted

**Context.** Node cannot decode PNG or render SVG without help. Putting
pngjs and resvg (a native binary) into the library would make every browser
user install them.

**Options.** One package with Node dependencies; one package with optional
peer dependencies (then `npx` cannot run the CLI out of the box); two
packages.

**Decision.** `@wingback/logo-splitter` has no dependencies.
`@wingback/logo-splitter-cli` depends on it, pngjs and `@resvg/resvg-js`, and
provides the `logo-splitter` command.

**Consequences.** Two packages to version. They are released together with
the same version number.

---

## D-04: Names: `@wingback` on npm, "icon" and "wordmark" in the API

**Date:** 2026-12-21 · **Status:** the npm part superseded by D-11; the naming of icon and wordmark stands

**Decision.** Packages live under the `@wingback` npm organisation, so
future Wingback Cloud packages share it. The API says `icon` and `wordmark`
(`icon_left`, `ICON_ONLY`): the words designers use, rather than "logomark"
or "symbol".

---

## D-05: Analyse at 1024 px, export at full size, always via relative boxes

**Date:** 2026-12-21 · **Status:** accepted

**Context.** Analysis cost grows with the pixel count; the output should be
as sharp as the input.

**Decision.** `splitLogo` runs on a raster of at most 1024 px. Every part
carries a relative box (0–1), which `cropImage` applies to the original at
full resolution and `cropSvg` to the SVG's own coordinates. Shrinking is
done by `prepareForAnalysis` in plain array code (area averaging,
premultiplied alpha) instead of a canvas or an image library.

**Consequences.** The same file gives the same split in every browser, in
Node and in the tests, because no platform resampler is involved.

---

## D-06: SVG parts are lossless viewBox windows

**Date:** 2026-12-21 · **Status:** accepted

**Options.** Re-trace the raster crop to vectors (loses fidelity); delete
the shapes outside the part (needs geometry for every SVG feature, easy to
get wrong with transforms, clip paths and strokes); keep the whole document
and window it with `viewBox`.

**Decision.** Window with `viewBox`. The original is nested exactly one
level deep, with an explicit `width` and `height` on its root. Entities
declared in an Illustrator doctype are written out before the doctype is
removed.

**Consequences.** Paths, gradients and styles are untouched. The hidden
shapes stay in the file (listed as a known limitation in
[ALGORITHM.md](ALGORITHM.md#known-limitations)); pruning them is a possible
later improvement. A first version nested the original two levels deep;
resvg clipped that wrongly, so it was reduced to one level.

---

## D-07: Refuse rather than guess

**Date:** 2026-12-21 · **Status:** accepted

**Decision.** A split needs exactly one confident icon and one confident
wordmark (confidence ≥ 0.7). Every other case returns a specific
`FailureReason`.

**Consequences.** Some splittable logos are refused. A wrong crop handed
over as a result is worse than a clear "no" with a reason.

---

## D-08: No background removal

**Date:** 2026-12-21 · **Status:** accepted

**Decision.** Images without transparency are refused with `NO_ALPHA`.
Keying out a background is a different, much harder problem (anti-aliased
edges, logos that contain the background colour).

**Consequences.** JPGs cannot be split. Background removal may come later as
a separate tool, not inside this library.

---

## D-09: A browser smoke test in three engines

**Date:** 2026-12-21 · **Status:** accepted

**Context.** The unit tests run in Node, which has no canvas, no
`createImageBitmap` and no SVG renderer, so the `/browser` entry point would
be untested.

**Decision.** `test-browser/smoke.mjs` serves the built package, opens it in
Chromium, Firefox and WebKit with Playwright, and splits a generated PNG and
SVG with `splitFile`. It runs in CI as its own job.

---

## D-10: One real logo, the Wingback example

**Date:** 2026-12-21 · **Status:** accepted

**Decision.** The unit tests draw their own shapes. The only real logo in
the repository is the Wingback logo in `examples/wingback`, which shows the
result in the README and is split by a test on every run. No other real
logos are added: a trademark cannot be placed under the MIT licence.

---

## D-11: npm organisation `@wingbackcloud`

**Date:** 2026-12-21 · **Status:** accepted · **Supersedes:** the npm part of D-04

The npm organisation was created as `wingbackcloud`, which matches the
product name Wingback Cloud. The packages are `@wingbackcloud/logo-splitter`
and `@wingbackcloud/logo-splitter-cli`; future Wingback Cloud packages go in
the same organisation. No version had been published under `@wingback`, so
nothing had to be deprecated.
