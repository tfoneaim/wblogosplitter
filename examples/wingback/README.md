# Example: the Wingback logo

| Input                          | Icon                                     | Wordmark                                         |
| ------------------------------ | ---------------------------------------- | ------------------------------------------------ |
| ![input](wingback.svg)         | ![icon](wingback_icon.svg)               | ![wordmark](wingback_wordmark.svg)               |
| [`wingback.svg`](wingback.svg) | [`wingback_icon.svg`](wingback_icon.svg) | [`wingback_wordmark.svg`](wingback_wordmark.svg) |

Made with:

```sh
npx @wingbackcloud/logo-splitter-cli examples/wingback/wingback.svg
```

The input is an Adobe Illustrator export. Both parts are lossless: each file
contains the original vector paths and shows its part through the `viewBox`.

A test (`packages/cli/test/node.test.ts`) splits this file on every CI run,
so a change that breaks a real logo fails the build.

**The Wingback logo is a trademark of Wingback and is not covered by this
repository's MIT licence.** It is included only as an example. Do not add
other real logos to this repository; the unit tests draw their own shapes.
