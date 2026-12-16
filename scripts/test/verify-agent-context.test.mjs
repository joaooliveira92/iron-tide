import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, describe, test } from "node:test";

import {
  checkHandoff,
  checkRepo,
  measureAlwaysOnBytes,
  rankAlwaysOnSources,
  run,
} from "../verify-agent-context.mjs";

const ROOT = resolve(import.meta.dirname, "..", "..");
const POLICY = JSON.parse(
  readFileSync(join(ROOT, "scripts/data/agent-context-policy.json"), "utf8"),
);
const FILES = [
  ".gitignore",
  ".claude/settings.json",
  ".claude/agents/search.md",
  ".claude/agents/grep.md",
  ".claude/agents/audit.md",
  ".claude/agents/runner.md",
  "CLAUDE.md",
  "AGENTS.md",
  ".ai/templates/task-prompt.md",
  ".ai/templates/task-brief.md",
  ".ai/templates/handoff.md",
  "docs/agents/desktop-snap.md",
  "apps/desktop/scripts/snap-args.ts",
  "scripts/data/agent-context-policy.json",
  "scripts/hooks/pre-tool-use-bash.mjs",
  "scripts/hooks/pre-tool-use-edit.mjs",
  "scripts/hooks/pre-tool-use-routing.mjs",
  "scripts/lib/agent-routing.mjs",
  "scripts/hooks/user-prompt-context.mjs",
  "scripts/hooks/session-telemetry.mjs",
  "scripts/hooks/stop-gate.mjs",
  "scripts/hooks/session-start-resume.mjs",
  "scripts/lib/session-resume.mjs",
  "scripts/lib/agent-guard.mjs",
  "scripts/lib/hook-telemetry.mjs",
  "scripts/lib/mutation-streak.mjs",
  "scripts/lib/transcript-context.mjs",
];
const created = [];

function copyTree() {
  const dir = mkdtempSync(join(tmpdir(), "bw-agent-context-"));
  created.push(dir);
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: dir });
  const skillFiles = readdirSync(join(ROOT, ".agents/skills"))
    .map((skill) => `.agents/skills/${skill}/SKILL.md`)
    .filter((file) => existsSync(join(ROOT, file)));
  for (const file of [...FILES, ...skillFiles]) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    copyFileSync(join(ROOT, file), join(dir, file));
  }
  execFileSync("git", ["add", "-f", "-A"], { cwd: dir });
  return dir;
}

const mutate = (dir, file, edit) => {
  const path = join(dir, file);
  writeFileSync(path, edit(readFileSync(path, "utf8")));
};

after(() => created.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

void describe("checkRepo", () => {
  void test("passes on the real repository", () => assert.deepEqual(checkRepo(ROOT), []));
  void test("passes on an exact copy of the governed files", () =>
    assert.deepEqual(checkRepo(copyTree()), []));
  void test("measures a positive always-on context total on the real repository", () =>
    assert.ok(measureAlwaysOnBytes(ROOT) > 0));
  void test("fails when always-on context grows past the ratchet", () => {
    const dir = copyTree();
    mutate(dir, "AGENTS.md", (t) => `${t}${"x".repeat(POLICY.alwaysOnMaxBytes)}`);
    assert.match(checkRepo(dir).join("\n"), /always-on context is \d+ bytes/u);
  });
  void test("does not count a user-only skill's frontmatter as always-on", () => {
    const dir = copyTree();
    mutate(dir, ".agents/skills/wait-what/SKILL.md", (t) =>
      t.replace(
        "disable-model-invocation: true",
        `disable-model-invocation: true\nx-note: ${"y".repeat(POLICY.alwaysOnMaxBytes)}`,
      ),
    );
    assert.deepEqual(checkRepo(dir), []);
  });
  void test("fails when a hook script is not wired in settings", () => {
    const dir = copyTree();
    mutate(dir, ".claude/settings.json", (t) => t.replace("pre-tool-use-bash.mjs", "other.mjs"));
    assert.match(checkRepo(dir).join("\n"), /PreToolUse does not run/u);
  });
  void test("fails when the resume hook is not wired for compact and resume", () => {
    const dir = copyTree();
    mutate(dir, ".claude/settings.json", (t) => t.replace("session-start-resume.mjs", "other.mjs"));
    assert.match(
      checkRepo(dir).join("\n"),
      /SessionStart does not run scripts\/hooks\/session-start-resume\.mjs/u,
    );
  });
  void test("fails when a command hook has no explicit timeout", () => {
    const dir = copyTree();
    mutate(dir, ".claude/settings.json", (t) => t.replace(/,\s*"timeout": 10/u, ""));
    assert.match(
      checkRepo(dir).join("\n"),
      /SessionStart:compact\|resume session-start-resume\.mjs has no explicit timeout/u,
    );
  });
  void test("fails when a command hook timeout is outside the policy bounds", () => {
    const dir = copyTree();
    mutate(dir, ".claude/settings.json", (t) => t.replace('"timeout": 10', '"timeout": 1'));
    mutate(dir, ".claude/settings.json", (t) => t.replace('"timeout": 30', '"timeout": 600'));
    const text = checkRepo(dir).join("\n");
    assert.match(text, /session-start-resume\.mjs timeout 1s is outside 10-120s/u);
    assert.match(text, /stop-gate\.mjs timeout 600s is outside 10-120s/u);
  });
  void test("fails when an agent lacks a model or is missing", () => {
    const dir = copyTree();
    mutate(dir, ".claude/agents/grep.md", (t) => t.replace(/^model:.*$/mu, ""));
    assert.match(checkRepo(dir).join("\n"), /grep\.md lacks model:/u);
    execFileSync("git", ["rm", "-q", "-f", ".claude/agents/runner.md"], { cwd: dir });
    assert.match(checkRepo(dir).join("\n"), /runner\.md must exist and be tracked/u);
  });
  void test("fails when an agent has no positive maxTurns", () => {
    const dir = copyTree();
    mutate(dir, ".claude/agents/search.md", (t) => t.replace(/^maxTurns:.*$/mu, ""));
    mutate(dir, ".claude/agents/grep.md", (t) => t.replace(/^maxTurns:.*$/mu, "maxTurns: 0"));
    const text = checkRepo(dir).join("\n");
    assert.match(text, /search\.md lacks a positive maxTurns/u);
    assert.match(text, /grep\.md lacks a positive maxTurns/u);
  });
  void test("fails when .claude is ignored again", () => {
    const dir = copyTree();
    mutate(dir, ".gitignore", (t) => t.replace("!.claude/agents/\n", ""));
    assert.match(checkRepo(dir).join("\n"), /\.gitignore must contain !\.claude\/agents\//u);
  });
  void test("fails when the standing subagent authorization or autonomy sections vanish", () => {
    const dir = copyTree();
    mutate(dir, "AGENTS.md", (t) => t.replace("Standing user authorization", "Maybe"));
    mutate(dir, ".ai/templates/task-prompt.md", (t) => t.replace("## Autonomy", "## Style"));
    mutate(dir, "AGENTS.md", (t) => t.replace("## Stop conditions", "## Halting"));
    const text = checkRepo(dir).join("\n");
    assert.match(text, /standing subagent authorization/u);
    assert.match(text, /task-prompt template is missing "## Autonomy"/u);
    assert.match(text, /AGENTS\.md is missing "## Stop conditions"/u);
  });
  void test("fails when a prompt template embeds skill text or grows past the limit", () => {
    const dir = copyTree();
    mutate(
      dir,
      ".ai/templates/task-prompt.md",
      (t) => `---\nname: frontend-design\n---\n${t}${"word ".repeat(POLICY.taskPromptMaxWords)}`,
    );
    const text = checkRepo(dir).join("\n");
    assert.match(text, /embeds skill frontmatter/u);
    assert.match(text, /limit/u);
  });
  void test("fails when a threshold is hardcoded outside the policy", () => {
    const dir = copyTree();
    mutate(
      dir,
      "scripts/lib/transcript-context.mjs",
      (t) => `${t}\nexport const LIMIT = ${POLICY.contextWarnTokens};\n`,
    );
    assert.match(checkRepo(dir).join("\n"), /hardcodes contextWarnTokens/u);
  });
  void test("fails when a doc states a different context limit than the policy", () => {
    const dir = copyTree();
    mutate(dir, "AGENTS.md", (text) => text.replaceAll("200k", "300k"));
    assert.match(checkRepo(dir).join("\n"), /AGENTS\.md must state contextBlockTokens as 200k/u);
  });
  void test("fails when a package AGENTS.md has no CLAUDE.md that imports it", () => {
    const dir = copyTree();
    mkdirSync(join(dir, "packages/alpha"), { recursive: true });
    writeFileSync(join(dir, "packages/alpha/AGENTS.md"), "# alpha\n");
    execFileSync("git", ["add", "-A"], { cwd: dir });
    assert.match(checkRepo(dir).join("\n"), /packages\/alpha\/CLAUDE\.md must exist/u);
    writeFileSync(join(dir, "packages/alpha/CLAUDE.md"), "# alpha\n");
    execFileSync("git", ["add", "-A"], { cwd: dir });
    assert.match(
      checkRepo(dir).join("\n"),
      /packages\/alpha\/CLAUDE\.md must start with @AGENTS\.md/u,
    );
    writeFileSync(join(dir, "packages/alpha/CLAUDE.md"), "@AGENTS.md\n");
    execFileSync("git", ["add", "-A"], { cwd: dir });
    assert.deepEqual(checkRepo(dir), []);
  });
  void test("ignores skill payloads and vendored AGENTS.md files", () => {
    const dir = copyTree();
    for (const path of [".agents/skills/x/AGENTS.md", "vendor/y/AGENTS.md", "repos/z/AGENTS.md"]) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), "# other\n");
    }
    execFileSync("git", ["add", "-f", "-A"], { cwd: dir });
    assert.deepEqual(checkRepo(dir), []);
  });
  void test("fails when the snap docs drift from the default size", () => {
    const dir = copyTree();
    mutate(dir, "docs/agents/desktop-snap.md", (t) => t.replaceAll("1280x800", "999x999"));
    assert.match(checkRepo(dir).join("\n"), /desktop-snap\.md must state 1280x800/u);
  });
});

void describe("always-on ranking", () => {
  void test("ranks sources largest first and sums to the measured total", () => {
    const ranking = rankAlwaysOnSources(ROOT);
    const bytes = ranking.map((row) => row.bytes);
    assert.deepEqual(
      bytes,
      [...bytes].sort((a, b) => b - a),
    );
    assert.equal(
      bytes.reduce((sum, value) => sum + value, 0),
      measureAlwaysOnBytes(ROOT),
    );
    assert.ok(ranking.every((row) => row.estTokens === Math.ceil(row.bytes / 4)));
  });
  void test("puts a grown instruction file at the top of the ranking", () => {
    const dir = copyTree();
    mutate(dir, "AGENTS.md", (t) => `${t}${"x".repeat(5000)}`);
    assert.equal(rankAlwaysOnSources(dir)[0].source, "AGENTS.md");
  });
  void test("the --rank report exits 0 and does not fail the ratchet", () => {
    const write = process.stdout.write.bind(process.stdout);
    const lines = [];
    process.stdout.write = (chunk) => {
      lines.push(String(chunk));
      return true;
    };
    try {
      assert.equal(run(["--rank"], ROOT), 0);
    } finally {
      process.stdout.write = write;
    }
    assert.match(lines.join(""), /^bytes\test_tokens\tsource\n/u);
    assert.match(lines.join(""), /total, alwaysOnMaxBytes \d+/u);
  });
});

void describe("handoff validation", () => {
  const good = [
    "# Handoff: x (d)",
    ...["Goal", "Done", "Next", "Decisions", "Blockers", "Validation", "Files", "Do not redo"].map(
      (h) => `## ${h}\n\nfine`,
    ),
  ].join("\n\n");
  void test("accepts a complete small handoff", () =>
    assert.deepEqual(checkHandoff(good, POLICY), []));
  void test("rejects missing sections, placeholders and oversize files", () => {
    assert.match(
      checkHandoff(good.replace("## Next", "## Later"), POLICY).join(),
      /missing "## Next"/u,
    );
    assert.match(checkHandoff(`${good}\n<fill this in>`, POLICY).join(), /placeholder/u);
    assert.match(
      checkHandoff(`${good}\n${"w ".repeat(POLICY.handoffMaxWords)}`, POLICY).join(),
      /limit/u,
    );
  });
  void test("the CLI validates a file and reports usage errors", () => {
    const dir = mkdtempSync(join(tmpdir(), "bw-handoff-"));
    created.push(dir);
    const file = join(dir, "h.md");
    writeFileSync(file, good);
    const write = process.stdout.write.bind(process.stdout);
    const writeErr = process.stderr.write.bind(process.stderr);
    process.stdout.write = () => true;
    process.stderr.write = () => true;
    try {
      assert.equal(run(["--handoff", file], ROOT), 0);
      assert.equal(run(["--handoff"], ROOT), 2);
      assert.equal(run(["--bogus"], ROOT), 2);
      writeFileSync(file, "# empty");
      assert.equal(run(["--handoff", file], ROOT), 1);
    } finally {
      process.stdout.write = write;
      process.stderr.write = writeErr;
    }
  });
});
