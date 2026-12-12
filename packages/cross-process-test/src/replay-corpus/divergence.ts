import type { LedgerName } from "./format.js";

export interface ReplayDivergence {
  readonly month: number;
  readonly turnNumber: number;
  readonly where:
    | "content"
    | "catalogue"
    | "initial"
    | "snapshot"
    | "commandDigest"
    | "verifier"
    | "roundtrip"
    | LedgerName;
  readonly entryIndex?: number;
  readonly expected: string;
  readonly actual: string;
  readonly expectedCount?: number;
  readonly actualCount?: number;
  readonly actualEntry?: string;
}

export function formatDivergence(d: ReplayDivergence): string {
  const entry = d.entryIndex === undefined ? "" : ` entry ${String(d.entryIndex)}`;
  const lines = [
    `month ${String(d.month)} (turn ${String(d.turnNumber)}) ${d.where}${entry}`,
    `  expected ${d.expected}`,
    `  actual   ${d.actual}`,
  ];
  if (d.expectedCount !== undefined && d.actualCount !== undefined) {
    lines.push(
      `  ledger length expected ${String(d.expectedCount)}, actual ${String(d.actualCount)}`,
    );
  }
  if (d.actualEntry !== undefined) lines.push(`  actual entry ${d.actualEntry}`);
  return `${lines.join("\n")}\n`;
}

export type VerifyOutcome =
  | { readonly ok: true; readonly months: number }
  | { readonly ok: false; readonly divergence: ReplayDivergence };
