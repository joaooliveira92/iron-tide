import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const { backtickScope, findDanglingDocRefs } = require("../lib/docs-backticks.cjs");

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "docs-backticks-"));
  for (const [rel, text] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  }
  return root;
}

void test("backtickScope keeps markdown under .ai/ and nothing else", () => {
  assert.deepEqual(
    backtickScope([
      ".ai/briefs/a.md",
      ".ai/decision-requests/0001.md",
      ".ai/tool.json",
      "docs/agents/x.md",
      ".opencode/agents/research.md",
      "README.md",
    ]),
    [".ai/briefs/a.md", ".ai/decision-requests/0001.md"],
  );
});

void test("a backticked docs/ path that does not exist is reported", () => {
  const root = fixture({
    "docs/real.md": "# Real\n",
    ".ai/briefs/planted.md": "See `docs/PLANTED-MISSING.md` for context.\n",
  });
  const { problems } = findDanglingDocRefs({ root, files: [".ai/briefs/planted.md"] });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /\.ai\/briefs\/planted\.md/);
  assert.match(problems[0], /docs\/PLANTED-MISSING\.md/);
});

void test("a backticked docs/ path that exists resolves cleanly", () => {
  const root = fixture({
    "docs/agents/golden-repinning.md": "# Golden repinning\n",
    ".ai/briefs/ok.md": "Follow `docs/agents/golden-repinning.md` exactly.\n",
  });
  const { problems, refCount } = findDanglingDocRefs({ root, files: [".ai/briefs/ok.md"] });
  assert.deepEqual(problems, []);
  assert.equal(refCount, 1);
});

void test("a fragment on a backticked docs/ path must name a real heading", () => {
  const root = fixture({
    "docs/guide.md": "# Guide\n\n## Setup Steps\n",
    ".ai/briefs/anchors.md":
      "Good `docs/guide.md#setup-steps` and bad `docs/guide.md#no-such-heading`.\n",
  });
  const { problems } = findDanglingDocRefs({ root, files: [".ai/briefs/anchors.md"] });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no-such-heading/);
});

void test("glob patterns, non-markdown paths, and unbackticked mentions are not treated as refs", () => {
  const root = fixture({
    ".ai/briefs/globs.md": [
      "Scope `docs/rules/*` and `docs/domain/*.md` and `docs/data.json`.",
      "A bare docs/not-backticked.md mention is prose.",
      "",
    ].join("\n"),
  });
  const { problems, refCount } = findDanglingDocRefs({ root, files: [".ai/briefs/globs.md"] });
  assert.deepEqual(problems, []);
  assert.equal(refCount, 0);
});

void test("references inside fenced code blocks are examples, not refs", () => {
  const root = fixture({
    ".ai/briefs/fenced.md": "```md\n`docs/only-in-a-sample.md`\n```\n",
  });
  const { problems } = findDanglingDocRefs({ root, files: [".ai/briefs/fenced.md"] });
  assert.deepEqual(problems, []);
});

void test("the repository itself passes the backticked docs/ scan", () => {
  const out = execFileSync("node", [path.join(repoRoot, "scripts", "docs-check.cjs")], {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  assert.match(out, /docs-check: ok/);
});
