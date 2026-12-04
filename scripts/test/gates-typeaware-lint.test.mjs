import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);
const workflow = readFileSync(new URL(".github/workflows/gates.yml", root), "utf8");
const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));

function jobBlock(name, nextName) {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  assert.notEqual(start, -1, `job ${name} is missing from gates.yml`);
  const end = nextName === undefined ? -1 : workflow.indexOf(`\n  ${nextName}:\n`, start);
  return end === -1 ? workflow.slice(start) : workflow.slice(start, end);
}

const lintStep = jobBlock("gates", "gates-ok")
  .split(/\n      - /)
  .slice(1)
  .map((step) => `      - ${step}`)
  .find((step) => /run: pnpm lint\s*$/m.test(step));

void test("gates.yml runs pnpm lint for pull requests into dev", () => {
  assert.ok(lintStep, "gates job never runs pnpm lint");
  assert.ok(!lintStep.includes("continue-on-error"), "the lint step must be blocking");
  assert.ok(
    !/base_ref|event_name/.test(lintStep),
    "the lint step must not be conditional on the PR base or event",
  );
});

void test("pnpm lint is the type-aware run that pnpm check runs", () => {
  assert.equal(pkg.scripts.lint, "vp lint .");
  assert.match(pkg.scripts["check:steps"], /pnpm lint &&/);
});

void test("the lint command fails a deliberately bad cast with TS2352", () => {
  const file = fileURLToPath(
    new URL(`packages/ai/test/zzBadCast${randomUUID().slice(0, 8)}.test.ts`, root),
  );
  writeFileSync(file, "export const bad = { a: 1 } as { b: string };\n");
  try {
    const result = spawnSync("pnpm", ["exec", "vp", "lint", file], {
      cwd: fileURLToPath(root),
      encoding: "utf8",
      shell: process.platform === "win32",
    });
    assert.equal(result.error, undefined, "lint could not be spawned");
    assert.notEqual(result.status, 0, "lint accepted a TS2352 bad cast");
    assert.match(`${result.stdout}${result.stderr}`, /TS2352/);
  } finally {
    rmSync(file, { force: true });
  }
});
