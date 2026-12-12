import { dynamicStateHash, unifiedSnapshotHash, type CampaignSnapshot } from "@bluewave/campaign";
import { canonicalSerialize, compareCodePoints, hashWithContext } from "@bluewave/deterministic";
import type { MonthResult } from "@bluewave/phase-engine";

import {
  DYNAMIC_HASH_FORMAT_VERSION,
  REPLAY_FORMAT_VERSION,
  type LedgerName,
  type ReplayFile,
} from "./format.js";

const CATALOGUE_CONTEXT = "bluewave/replay-corpus/catalogue/v1";

export function catalogueFingerprint(snapshot: CampaignSnapshot): string {
  return hashWithContext(canonicalSerialize(snapshot.world.technologies ?? []), CATALOGUE_CONTEXT);
}

export function replayStateHash(formatVersion: number, snapshot: CampaignSnapshot): string {
  return formatVersion >= DYNAMIC_HASH_FORMAT_VERSION
    ? dynamicStateHash(snapshot)
    : unifiedSnapshotHash(snapshot);
}

type MonthCheckpoint = ReplayFile["months"][number];

const ENTRY_CONTEXT = "bluewave/replay-corpus/ledger-entry/v1";

export const LEDGER_ORDER: readonly LedgerName[] = ["command", "event", "financial", "random"];

export function firstLedgerDifference(
  expected: readonly string[],
  actual: readonly string[],
): { entryIndex: number; expected: string; actual: string } | undefined {
  const length = Math.max(expected.length, actual.length);
  for (let entryIndex = 0; entryIndex < length; entryIndex++) {
    if (expected[entryIndex] !== actual[entryIndex]) {
      return {
        entryIndex,
        expected: expected[entryIndex] ?? "(missing)",
        actual: actual[entryIndex] ?? "(missing)",
      };
    }
  }
  return undefined;
}

function plain(value: unknown): unknown {
  if (value instanceof Map) {
    const entries = [...value].map(([key, item]) => [plain(key), plain(item)] as const);
    entries.sort((a, b) => compareCodePoints(canonicalSerialize(a[0]), canonicalSerialize(b[0])));
    return { $map: entries };
  }
  if (value instanceof Set) {
    return {
      $set: [...value]
        .map(plain)
        .sort((a, b) => compareCodePoints(canonicalSerialize(a), canonicalSerialize(b))),
    };
  }
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = plain(item);
    return out;
  }
  return value;
}

function ledgerCheckpoint(entries: readonly unknown[]): MonthCheckpoint["ledgers"]["command"] {
  return {
    count: entries.length,
    entryHashes: entries.map((entry) =>
      hashWithContext(canonicalSerialize(plain(entry)), ENTRY_CONTEXT),
    ),
  };
}

export function monthCheckpoint(
  turnNumber: number,
  result: MonthResult,
  commands: MonthCheckpoint["commands"] = [],
  formatVersion: number = REPLAY_FORMAT_VERSION,
): MonthCheckpoint {
  return {
    turnNumber,
    commands,
    snapshotHash: replayStateHash(formatVersion, result.finalSnapshot),
    ledgers: {
      command: ledgerCheckpoint(result.commandLedger.all),
      event: ledgerCheckpoint(result.eventLedger.all),
      financial: ledgerCheckpoint(result.financialLedger.all),
      random: ledgerCheckpoint(result.randomLedger.all),
    },
  };
}

export function ledgerEntryText(
  result: MonthResult,
  ledger: LedgerName,
  index: number,
): string | undefined {
  const entry = {
    command: result.commandLedger.all,
    event: result.eventLedger.all,
    financial: result.financialLedger.all,
    random: result.randomLedger.all,
  }[ledger][index];
  return entry === undefined ? undefined : canonicalSerialize(plain(entry));
}
