"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { sanitizeForScan, documentAnchors } = require("./doc-anchors.cjs");

const DOC_REF_RE = /`docs\/([^`\s*]+\.md)(?:#([^`\s]*))?`/g;

function backtickScope(files) {
  return files.filter((f) => f.startsWith(".ai/") && f.endsWith(".md"));
}

function findDanglingDocRefs({ root, files }) {
  const problems = [];
  const anchorCache = new Map();
  let refCount = 0;
  for (const file of files) {
    const text = sanitizeForScan(fs.readFileSync(path.join(root, file), "utf8"));
    for (const m of text.matchAll(DOC_REF_RE)) {
      refCount++;
      const target = `docs/${m[1]}`;
      const fragment = m[2] ?? null;
      const abs = path.join(root, target);
      if (!fs.existsSync(abs)) {
        problems.push(`dangling docs ref: ${file} -> \`${target}\``);
        continue;
      }
      if (fragment === null) continue;
      let anchors = anchorCache.get(abs);
      if (!anchors) {
        anchors = documentAnchors(fs.readFileSync(abs, "utf8"));
        anchorCache.set(abs, anchors);
      }
      if (!anchors.has(fragment)) {
        problems.push(
          `dangling docs anchor: ${file} -> \`${target}#${fragment}\` (no heading "#${fragment}")`,
        );
      }
    }
  }
  return { problems, refCount };
}

module.exports = { backtickScope, findDanglingDocRefs };
