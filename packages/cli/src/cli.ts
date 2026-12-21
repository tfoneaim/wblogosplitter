#!/usr/bin/env node
/**
 * `logo-splitter`: split logo files into icon and wordmark files.
 *
 * Exit codes: 0 when every file was split, 2 when at least one could not be
 * split (the reason is printed), 1 on a usage or read error.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { REASON_TEXT, splitPath, type PathSplit } from "./node.js";

const HELP = `Usage: logo-splitter [options] <file...>

Split logos into their icon and their wordmark.
PNG in gives PNG out at full resolution; SVG in gives lossless SVG out.
The logo needs a transparent background.

Options:
  -o, --out <dir>   Write the parts here (default: next to each input)
      --dry-run     Analyse only, write nothing
      --json        Print machine-readable results
  -h, --help        Show this help
  -v, --version     Show the version

Writes <name>_icon.<ext> and <name>_wordmark.<ext> for each file it can split.
No code? Use it in the browser: https://wingback.cloud/tools/logo-splitter/
`;

function version(): string {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
    version: string;
  };
  return pkg.version;
}

async function main(argv: string[]): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        out: { type: "string", short: "o" },
        "dry-run": { type: "boolean" },
        json: { type: "boolean" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n\n${HELP}`);
    return 1;
  }
  const { values, positionals } = parsed;
  if (values.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (values.version) {
    process.stdout.write(`${version()}\n`);
    return 0;
  }
  if (positionals.length === 0) {
    process.stderr.write(HELP);
    return 1;
  }

  const results: PathSplit[] = [];
  let failedToRead = false;
  for (const input of positionals) {
    try {
      results.push(await splitPath(input, { outDir: values.out, dryRun: values["dry-run"] }));
    } catch (error) {
      failedToRead = true;
      process.stderr.write(`${(error as Error).message}\n`);
    }
  }

  if (values.json) {
    process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
  } else {
    for (const { input, result, written } of results) {
      if (result.status === "split") {
        const where = written ? `\n  → ${written.icon}\n  → ${written.wordmark}` : " (dry run)";
        process.stdout.write(`✓ ${input}: split, ${result.layout.replace("_", " ")}${where}\n`);
      } else {
        process.stdout.write(`✗ ${input}: ${REASON_TEXT[result.reason]} (${result.reason})\n`);
      }
    }
  }

  if (failedToRead) return 1;
  return results.every((r) => r.result.status === "split") ? 0 : 2;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exit(1);
  },
);
