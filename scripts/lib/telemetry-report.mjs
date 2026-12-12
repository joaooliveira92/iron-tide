import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const EVENTS_SUFFIX = ".events.jsonl";

export function readEvents(dir) {
  const events = [];
  let skipped = 0;
  let names;
  try {
    names = readdirSync(dir).filter((name) => name.endsWith(EVENTS_SUFFIX));
  } catch {
    return { events, skipped };
  }
  for (const name of names.sort()) {
    for (const line of readFileSync(join(dir, name), "utf8").split("\n")) {
      if (line.trim() === "") continue;
      try {
        events.push(JSON.parse(line));
      } catch {
        skipped += 1;
      }
    }
  }
  return { events, skipped };
}

export function summarize(events, { minChars }) {
  const byType = {};
  const tools = new Map();
  for (const event of events) {
    const type = event.event_type ?? "unknown";
    byType[type] = (byType[type] ?? 0) + 1;
    if (event.tool === undefined || event.tool === null) continue;
    const name = event.tool.name ?? "unknown";
    const row = tools.get(name) ?? {
      name,
      calls: 0,
      errors: 0,
      totalChars: 0,
      maxChars: 0,
      overThreshold: 0,
    };
    const chars = event.tool.result_chars ?? 0;
    row.calls += 1;
    if (event.tool.is_error === true) row.errors += 1;
    row.totalChars += chars;
    row.maxChars = Math.max(row.maxChars, chars);
    if (chars >= minChars) row.overThreshold += 1;
    tools.set(name, row);
  }
  const ranked = [...tools.values()].sort(
    (a, b) => b.totalChars - a.totalChars || a.name.localeCompare(b.name),
  );
  return { events: events.length, byType, tools: ranked, minChars };
}

export function renderReport(summary) {
  const lines = [
    `events: ${summary.events}`,
    `by type: ${JSON.stringify(summary.byType)}`,
    `results at or above ${summary.minChars} chars are counted as large`,
    "tool\tcalls\terrors\ttotal_chars\tmax_chars\tlarge",
  ];
  for (const row of summary.tools) {
    lines.push(
      [row.name, row.calls, row.errors, row.totalChars, row.maxChars, row.overThreshold].join("\t"),
    );
  }
  return `${lines.join("\n")}\n`;
}
