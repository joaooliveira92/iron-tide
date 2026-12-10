import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";

import { readEvents, renderReport, summarize } from "../lib/telemetry-report.mjs";

let sandbox;
before(() => {
  sandbox = mkdtempSync(join(tmpdir(), "agent-telemetry-"));
});
after(() => rmSync(sandbox, { recursive: true, force: true }));

const STAMP = "2026-12-01T10:00:00.000Z";
const tool = (name, chars, extra = {}) => ({
  schema_version: 1,
  timestamp: STAMP,
  session_id: "sess-1",
  agent_id: null,
  event_type: "PostToolUse",
  tool: {
    name,
    result_chars: chars,
    result_lines: 1,
    is_error: false,
    file_path: null,
    command_head: null,
    ...extra,
  },
});

void describe("summarize", () => {
  void test("ranks tools by total result volume and counts results over the threshold", () => {
    const events = [
      tool("Read", 12_000),
      tool("Read", 500),
      tool("Bash", 30_000),
      tool("Grep", 100),
      {
        schema_version: 1,
        timestamp: STAMP,
        session_id: "s",
        agent_id: null,
        event_type: "SubagentStart",
      },
    ];
    const summary = summarize(events, { minChars: 10_000 });
    assert.equal(summary.events, 5);
    assert.deepEqual(summary.byType, { PostToolUse: 4, SubagentStart: 1 });
    assert.deepEqual(
      summary.tools.map((row) => row.name),
      ["Bash", "Read", "Grep"],
    );
    assert.deepEqual(summary.tools[1], {
      name: "Read",
      calls: 2,
      errors: 0,
      totalChars: 12_500,
      maxChars: 12_000,
      overThreshold: 1,
    });
  });

  void test("counts failures and ignores tool-failure events without a tool section", () => {
    const events = [
      tool("Bash", 5, { is_error: true }),
      { schema_version: 1, timestamp: STAMP, event_type: "PostToolUseFailure" },
    ];
    const summary = summarize(events, { minChars: 10 });
    assert.equal(summary.tools.length, 1);
    assert.equal(summary.tools[0].name, "Bash");
    assert.equal(summary.tools[0].errors, 1);
  });
});

void describe("readEvents", () => {
  void test("reads only *.events.jsonl files and skips malformed lines", () => {
    const dir = join(sandbox, "read");
    mkdirSync(dir, { recursive: true });
    const good = JSON.stringify(tool("Bash", 42));
    writeFileSync(join(dir, "a.events.jsonl"), `${good}\nnot json\n\n${good}\n`);
    writeFileSync(join(dir, "a.state.json"), '{"ignored":true}\n');
    const { events, skipped } = readEvents(dir);
    assert.equal(events.length, 2);
    assert.equal(skipped, 1);
  });

  void test("returns no events for a directory that does not exist", () => {
    const { events, skipped } = readEvents(join(sandbox, "missing"));
    assert.deepEqual(events, []);
    assert.equal(skipped, 0);
  });
});

void describe("renderReport", () => {
  void test("prints the event count and one row per tool", () => {
    const text = renderReport(summarize([tool("Bash", 20_000)], { minChars: 10_000 }));
    assert.match(text, /events: 1/u);
    assert.match(text, /Bash/u);
    assert.match(text, /20000/u);
  });
});
