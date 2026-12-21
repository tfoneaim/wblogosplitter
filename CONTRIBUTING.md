# Contributing

Issues and pull requests are welcome.

## Setup

```sh
pnpm install
pnpm check                                          # format, build, typecheck, unit tests
pnpm --filter @wingbackcloud/logo-splitter test:browser  # needs: pnpm --filter @wingbackcloud/logo-splitter exec playwright install
```

## Rules

- **No real logos in the repository** apart from `examples/wingback`.
  Trademarks cannot be relicensed under MIT. Draw test shapes with the
  helpers in `packages/logo-splitter/test/fixtures.ts`. If a real logo splits
  wrongly, open an issue with a link to it, and add a drawn fixture that
  reproduces the problem.
- **A threshold change needs a test** that shows the logo it fixes and that
  the existing cases still pass. Every threshold is in `constants.ts` and
  described in [docs/ALGORITHM.md](docs/ALGORITHM.md); update both.
- **The core stays pure**: no DOM, no Node APIs and no dependencies in
  `packages/logo-splitter/src` outside `browser.ts`.
- **Refuse rather than guess.** A change that makes more logos split by
  cropping some of them wrongly will not be merged.
- A decision a reasonable person could have made differently gets an entry
  in [docs/DECISIONS.md](docs/DECISIONS.md).

## Releasing

1. Update both `package.json` versions (they move together) and `CHANGELOG.md`.
2. `pnpm check` and the browser smoke test pass.
3. `pnpm -r publish --access public` from a clean `main`.
