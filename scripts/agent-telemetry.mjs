#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { telemetryDir } from "./lib/hook-telemetry.mjs";
import { readEvents, renderReport, summarize } from "./lib/telemetry-report.mjs";

const POLICY_PATH = resolve(import.meta.dirname, "data/agent-context-policy.json");
const DEFAULT_MIN_CHARS = 10_000;

function parseArgs(argv) {
  const options = { minChars: DEFAULT_MIN_CHARS, sinceHours: null };
  for (let i = 0; i < argv.length; i += 1) {
    const value = Number(argv[i + 1]);
    if (argv[i] === "--min-chars" && Number.isInteger(value) && value >= 0) {
      options.minChars = value;
      i += 1;
    } else if (argv[i] === "--hours" && value > 0) {
      options.sinceHours = value;
      i += 1;
    } else {
      throw new Error(`unknown or invalid argument: ${argv[i]}`);
    }
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const policy = JSON.parse(readFileSync(POLICY_PATH, "utf8"));
  const { events, skipped } = readEvents(telemetryDir(policy));
  const cutoff = options.sinceHours === null ? null : Date.now() - options.sinceHours * 3_600_000;
  const inWindow =
    cutoff === null ? events : events.filter((event) => Date.parse(event.timestamp) >= cutoff);
  process.stdout.write(renderReport(summarize(inWindow, { minChars: options.minChars })));
  if (skipped > 0) process.stdout.write(`skipped malformed lines: ${skipped}\n`);
  return 0;
}

try {
  process.exitCode = main();
} catch (error) {
  process.stderr.write(`agent-telemetry: ${error.message}\n`);
  process.exitCode = 1;
}
