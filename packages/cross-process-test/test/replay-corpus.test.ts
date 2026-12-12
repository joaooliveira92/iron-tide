import { readFileSync, readdirSync } from "node:fs";

import { CommandLedger } from "@bluewave/commands";
import { SafeInt } from "@bluewave/contracts";
import { ReplayVerifier, type MonthResult } from "@bluewave/phase-engine";
import { Result } from "effect";
import { describe, expect, it, vi } from "vite-plus/test";

import type { CampaignSnapshot } from "@bluewave/campaign";
import type { CommandBody, CommandEnvelope, SetResearchPriorityCommand } from "@bluewave/commands";
import type { CompilerInput } from "@bluewave/content-compiler";
import type { ContentInputPerturbation } from "../src/production-pack.js";
import {
  decodeReplayFile,
  formatDivergence,
  recordReplay,
  serializeReplayFile,
  verifyReplay,
  type ExecutorPerturbation,
  type ReplayScenario,
  type RoundTripOptions,
} from "../src/replay-corpus/index.js";

const SCENARIO: ReplayScenario = { id: "test-two-months", seed: "replay-test", months: 2 };

function tamper(text: string, edit: (file: Record<string, any>) => void): string {
  const file = JSON.parse(text);
  edit(file);
  return JSON.stringify(file);
}

function verified(text: string) {
  const result = verifyReplay(text);
  if (Result.isFailure(result)) throw new Error(result.failure.message);
  return result.success;
}

describe("replay corpus record/verify", () => {
  const recorded = recordReplay(SCENARIO);

  it("records byte-identical files for the same scenario", () => {
    expect(recordReplay(SCENARIO)).toBe(recorded);
  });

  it("verifies an unmodified replay", () => {
    expect(verified(recorded)).toEqual({ ok: true, months: 2 });
  });

  it("fails a tampered snapshot checkpoint at its month", () => {
    const outcome = verified(
      tamper(recorded, (f) => {
        f.months[1].snapshotHash = "0".repeat(64);
      }),
    );
    expect(outcome).toMatchObject({ ok: false, divergence: { month: 2, where: "snapshot" } });
  });

  it("localises a tampered ledger entry to its ledger and index", () => {
    const outcome = verified(
      tamper(recorded, (f) => {
        f.months[0].ledgers.financial.entryHashes[3] = "f".repeat(64);
      }),
    );
    expect(outcome).toMatchObject({
      ok: false,
      divergence: { month: 1, where: "financial", entryIndex: 3 },
    });
  });

  it("rejects an unknown format version with a clear error", () => {
    const result = verifyReplay(tamper(recorded, (f) => (f.formatVersion = 99)));
    expect(Result.isFailure(result) && result.failure.message).toContain("format version 99");
  });

  it("rejects excess properties", () => {
    const result = verifyReplay(tamper(recorded, (f) => (f.surprise = true)));
    expect(Result.isFailure(result) && result.failure.message).toContain("surprise");
  });
});

function divergenceOf(text: string) {
  const outcome = verified(text);
  if (outcome.ok) throw new Error("expected a divergence");
  return outcome.divergence;
}

describe("replay corpus first-divergence report", () => {
  const recorded = recordReplay(SCENARIO);
  const tampered = tamper(recorded, (f) => {
    f.months[0].ledgers.event.entryHashes[2] = "a".repeat(64);
  });

  it("shows expected and actual hashes and the actual entry value", () => {
    const d = divergenceOf(tampered);
    expect(d).toMatchObject({
      month: 1,
      where: "event",
      entryIndex: 2,
      expected: "a".repeat(64),
      expectedCount: 84,
      actualCount: 84,
    });
    expect(d.actual).toMatch(/^[0-9a-f]{64}$/);
    expect(d.actual).not.toBe(d.expected);
    expect(() => JSON.parse(d.actualEntry ?? "")).not.toThrow();
  });

  it("reports a ledger that grew or shrank at the first missing entry", () => {
    const d = divergenceOf(
      tamper(recorded, (f) => {
        const l = f.months[0].ledgers.event;
        l.entryHashes.pop();
        l.count -= 1;
      }),
    );
    expect(d).toMatchObject({ where: "event", entryIndex: 83, actual: expect.any(String) });
    expect(d.expected).toBe("(missing)");
    expect(d.expectedCount).toBe(83);
    expect(d.actualCount).toBe(84);
  });

  it("formats a stable, platform-independent report", () => {
    const report = formatDivergence(divergenceOf(tampered));
    expect(report).toBe(formatDivergence(divergenceOf(tampered)));
    expect(report).not.toContain("\r");
    expect(report).toContain("month 1");
    expect(report).toContain("event entry 2");
    expect(report).toContain("expected " + "a".repeat(64));
    expect(report).toContain("ledger length expected 84, actual 84");
    expect(report).toContain("actual entry ");
  });
});

describe("replay file format parity", () => {
  const fixture = readFileSync(
    new URL("../../../golden/replays/production-1880-12m.replay.json", import.meta.url),
    "utf8",
  );

  it("decodes the checked-in replay and re-encodes it byte-identically", () => {
    const decoded = decodeReplayFile(fixture);
    if (Result.isFailure(decoded)) throw new Error(decoded.failure.message);
    expect(serializeReplayFile(decoded.success)).toBe(fixture);
  });

  it("rejects a ledger whose count disagrees with its entry hashes", () => {
    const result = decodeReplayFile(
      tamper(fixture, (f) => {
        f.months[0].ledgers.event.count += 1;
      }),
    );
    expect(Result.isFailure(result) && result.failure.message).toContain("count");
  });
});

describe("replay corpus mutation check", () => {
  const recorded = recordReplay(SCENARIO);

  function perturbed(perturb: ExecutorPerturbation) {
    const result = verifyReplay(recorded, { perturb });
    if (Result.isFailure(result)) throw new Error(result.failure.message);
    return result.success;
  }

  const rogueCommand = (snapshot: Parameters<NonNullable<ExecutorPerturbation["commands"]>>[0]) => {
    const body: SetResearchPriorityCommand = {
      type: "SetResearchPriority",
      nationId: [...snapshot.nations.keys()][0] ?? "",
      fieldPriorities: {},
    };
    return [
      {
        commandId: "mutation-1",
        version: "0.1.0",
        expectedSnapshotHash: "0".repeat(64),
        idempotencyKey: "mutation-1",
        timestamp: "test",
        body,
      },
    ] as CommandEnvelope<CommandBody>[];
  };

  const treasuryPlusOne = (
    snapshot: Parameters<NonNullable<ExecutorPerturbation["snapshot"]>>[0],
  ) => {
    const nations = new Map(snapshot.nations);
    const [id, nation] = [...nations][0]!;
    nations.set(id, {
      ...nation,
      treasury: (Number(nation.treasury) + 1) as typeof nation.treasury,
    });
    return { ...snapshot, nations };
  };

  it("keeps an unperturbed run green", () => {
    expect(verified(recorded)).toEqual({ ok: true, months: 2 });
  });

  it("detects an injected command at the command ledger", () => {
    const outcome = perturbed({ month: 2, commands: rogueCommand });
    expect(outcome).toMatchObject({
      ok: false,
      divergence: { month: 2, where: "command", entryIndex: 0, expectedCount: 0, actualCount: 1 },
    });
  });

  it("detects an extra financial transaction at the financial ledger", () => {
    const outcome = perturbed({
      month: 2,
      afterExecute: (result) => {
        const last = result.financialLedger.all.at(-1)!;
        result.financialLedger.append({
          campaignMonth: last.campaignMonth,
          phaseId: last.phaseId,
          nationId: last.nationId,
          categoryId: last.categoryId,
          debit: last.debit,
          credit: last.credit,
          previousBalance: last.newBalance,
          newBalance: last.newBalance,
          reason: "mutation",
        });
      },
    });
    expect(outcome).toMatchObject({
      ok: false,
      divergence: { month: 2, where: "financial", entryIndex: 59, expected: "(missing)" },
    });
  });

  it("detects an extra random draw at the random ledger", () => {
    const outcome = perturbed({
      month: 1,
      afterExecute: (result) => {
        result.randomLedger.record({
          streamId: "mutation",
          entityKey: "mutation",
          phase: "mutation",
          rulesetVersion: "0.1.0",
          inputHash: "0".repeat(64),
          draw: 1,
          outcome: "mutation",
          reasonCode: "MUTATION",
        });
      },
    });
    expect(outcome).toMatchObject({
      ok: false,
      divergence: { month: 1, where: "random", entryIndex: 747, expected: "(missing)" },
    });
  });

  it("detects a changed seed at the first diverging ledger of the month", () => {
    const outcome = perturbed({ month: 1, seed: (seed) => `${seed}!` });
    expect(outcome).toMatchObject({ ok: false, divergence: { month: 1, where: "event" } });
  });

  it("detects changed month state at the event ledger", () => {
    const outcome = perturbed({ month: 1, snapshot: treasuryPlusOne });
    expect(outcome).toMatchObject({
      ok: false,
      divergence: { month: 1, where: "event", entryIndex: 0 },
    });
  });
});

describe("replay corpus pinned probe mutations", () => {
  const recorded = recordReplay(SCENARIO);
  const maltaWar = readFileSync(
    new URL(
      "../../../golden/replays/production-1880-4m-malta-war-engine-digests.replay.json",
      import.meta.url,
    ),
    "utf8",
  );

  function withInput(text: string, contentInput: ContentInputPerturbation) {
    const result = verifyReplay(text, { contentInput });
    if (Result.isFailure(result)) throw new Error(result.failure.message);
    return result.success;
  }

  function treasuryPlusOne(snapshot: CampaignSnapshot): CampaignSnapshot {
    const nations = new Map(snapshot.nations);
    const [id, nation] = [...nations][0]!;
    nations.set(id, {
      ...nation,
      treasury: (Number(nation.treasury) + 1) as typeof nation.treasury,
    });
    return { ...snapshot, nations };
  }

  function editFirstRow(
    input: CompilerInput,
    files: readonly string[] | undefined,
    edit: (row: Record<string, unknown>) => Record<string, unknown>,
  ): CompilerInput {
    const key = files?.[0] ?? "";
    const rows = input.documents?.[key];
    if (!Array.isArray(rows)) throw new Error(`content document ${key} is not a list`);
    const [first, ...rest] = rows as Record<string, unknown>[];
    return { ...input, documents: { ...input.documents, [key]: [edit(first!), ...rest] } };
  }

  const legacy = tamper(recorded, (f) => {
    f.formatVersion = 2;
    f.contentHash = "a".repeat(64);
  });

  it("records no content hash in the current format", () => {
    expect(JSON.parse(recorded)).toMatchObject({ formatVersion: 4 });
    expect(JSON.parse(recorded)).not.toHaveProperty("contentHash");
    const decoded = decodeReplayFile(
      tamper(recorded, (f) => {
        f.contentHash = "a".repeat(64);
      }),
    );
    expect(Result.isFailure(decoded)).toBe(true);
  });

  it("passes a content edit that moves no checkpoint", () => {
    const outcome = withInput(recorded, (input) =>
      editFirstRow(input, input.areaFiles, (row) => ({ ...row, name: `${String(row["name"])}!` })),
    );
    expect(outcome).toMatchObject({ ok: true });
  });

  it("detects a changed content bundle at the content check of a legacy replay", () => {
    const outcome = withInput(legacy, (input) =>
      editFirstRow(input, input.technologyFiles, (row) => ({
        ...row,
        cost: Number(row["cost"]) + 1,
      })),
    );
    expect(outcome).toMatchObject({ ok: false, divergence: { month: 0, where: "content" } });
    if (!outcome.ok) expect(outcome.divergence.actual).not.toBe(outcome.divergence.expected);
  });

  function withExtraTechnology(snapshot: CampaignSnapshot): CampaignSnapshot {
    const [first] = snapshot.world.technologies ?? [];
    const added = { ...first!, techId: "TECH_ISSUE_993_LATE", cost: SafeInt(500) };
    return {
      ...snapshot,
      world: { ...snapshot.world, technologies: [...(snapshot.world.technologies ?? []), added] },
    };
  }

  it("passes a technology added to the static catalogue", () => {
    const result = verifyReplay(recorded, { initial: withExtraTechnology });
    if (Result.isFailure(result)) throw new Error(result.failure.message);
    expect(result.success).toMatchObject({ ok: true });
  });

  it("fails when engine output mutates the catalogue", () => {
    const result = verifyReplay(recorded, {
      perturb: { month: 1, closing: (snapshot) => withExtraTechnology(snapshot) },
    });
    if (Result.isFailure(result)) throw new Error(result.failure.message);
    expect(result.success).toMatchObject({
      ok: false,
      divergence: { month: 1, where: "catalogue" },
    });
  });

  it("detects a changed initial snapshot at the initial check", () => {
    const result = verifyReplay(recorded, { initial: treasuryPlusOne });
    if (Result.isFailure(result)) throw new Error(result.failure.message);
    expect(result.success).toMatchObject({
      ok: false,
      divergence: { month: 0, where: "initial" },
    });
  });

  it("detects a changed closing snapshot at the snapshot checkpoint", () => {
    const result = verifyReplay(recorded, { perturb: { month: 2, closing: treasuryPlusOne } });
    if (Result.isFailure(result)) throw new Error(result.failure.message);
    expect(result.success).toMatchObject({
      ok: false,
      divergence: { month: 2, where: "snapshot" },
    });
  });

  it("detects a symmetric change to the command ledger digest in a checked-in replay", () => {
    expect(verified(maltaWar)).toEqual({ ok: true, months: 4 });
    const original: unknown = Reflect.get(CommandLedger.prototype, "hash");
    if (typeof original !== "function") throw new Error("CommandLedger.hash is not a function");
    const spy = vi.spyOn(CommandLedger.prototype, "hash").mockImplementation(function (
      this: CommandLedger,
    ) {
      const digest = String(Reflect.apply(original, this, []));
      return `${digest.slice(0, 63)}${digest.endsWith("0") ? "1" : "0"}`;
    });
    try {
      expect(verified(maltaWar)).toMatchObject({
        ok: false,
        divergence: { month: 1, where: "commandDigest" },
      });
    } finally {
      spy.mockRestore();
    }
  });

  it("detects a changed replay verifier output in a checked-in replay", () => {
    const original: unknown = Reflect.get(ReplayVerifier.prototype, "verify");
    if (typeof original !== "function") throw new Error("ReplayVerifier.verify is not a function");
    const spy = vi.spyOn(ReplayVerifier.prototype, "verify").mockImplementation(function (
      this: ReplayVerifier,
      ...args: Parameters<ReplayVerifier["verify"]>
    ) {
      const outcome: ReturnType<ReplayVerifier["verify"]> = Reflect.apply(original, this, args);
      return { ...outcome, steps: outcome.steps.slice(1) };
    });
    try {
      expect(verified(maltaWar)).toMatchObject({
        ok: false,
        divergence: { month: 1, where: "verifier" },
      });
    } finally {
      spy.mockRestore();
    }
  });

  it("detects changed battle generation output in a checked-in replay", () => {
    const manifestHashes = (run: (capture: (result: MonthResult) => void) => unknown) => {
      let hashes: string[] = [];
      run((result) => {
        hashes = (result.finalSnapshot.wars.battleManifests ?? []).map((m) => m.manifestHash);
      });
      return hashes;
    };
    const baseline = manifestHashes((afterExecute) =>
      verifyReplay(maltaWar, { perturb: { month: 2, afterExecute } }),
    );
    expect(baseline.length).toBeGreaterThan(0);
    const perturbed = manifestHashes((afterExecute) =>
      verifyReplay(maltaWar, {
        perturb: {
          month: 2,
          afterExecute,
          snapshot: (snapshot) => {
            const nations = new Map(snapshot.nations);
            for (const [id, nation] of nations) {
              nations.set(id, {
                ...nation,
                fleets: nation.fleets.map((fleet) => ({
                  ...fleet,
                  ships: fleet.ships.map((ship, index) =>
                    index === 0 ? { ...ship, isUnderConstruction: true } : ship,
                  ),
                })),
              });
            }
            return { ...snapshot, nations };
          },
        },
      }),
    );
    expect(perturbed).not.toEqual(baseline);
  });
});

describe("replay corpus save/load round-trip", () => {
  const replayDir = new URL("../../../golden/replays/", import.meta.url);
  const recorded = recordReplay(SCENARIO);

  function roundTripped(text: string, roundTrip: RoundTripOptions = {}) {
    const result = verifyReplay(text, { roundTrip });
    if (Result.isFailure(result)) throw new Error(result.failure.message);
    return result.success;
  }

  it("matches the uninterrupted run after a production save and load every month", () => {
    expect(roundTripped(recorded)).toEqual({ ok: true, months: 2 });
  });

  for (const name of readdirSync(replayDir).filter((n) => n.endsWith(".replay.json"))) {
    it(`holds for the checked-in replay ${name}`, () => {
      const text = readFileSync(new URL(name, replayDir), "utf8");
      expect(roundTripped(text)).toMatchObject({ ok: true });
    });
  }

  it("catches a lossy save and locates the month that lost data", () => {
    const dropped = roundTripped(recorded, {
      lossy: (snapshot, month) => (month === 1 ? dropFirstNationTreasury(snapshot) : snapshot),
    });
    expect(dropped).toMatchObject({ ok: false, divergence: { month: 1, where: "roundtrip" } });
    if (!dropped.ok) {
      expect(dropped.divergence.expected).toMatch(/^[0-9a-f]{64}$/);
      expect(dropped.divergence.actual).not.toBe(dropped.divergence.expected);
      expect(formatDivergence(dropped.divergence)).toContain("month 1 (turn 1) roundtrip");
    }
  });

  it("reports a save that cannot be loaded back", () => {
    const outcome = roundTripped(recorded, {
      lossy: (snapshot, month) => (month === 1 ? { ...snapshot, version: 7 as never } : snapshot),
    });
    expect(outcome).toMatchObject({ ok: false, divergence: { month: 1, where: "roundtrip" } });
  });
});

function dropFirstNationTreasury(snapshot: CampaignSnapshot): CampaignSnapshot {
  const nations = new Map(snapshot.nations);
  const [id, nation] = [...nations][0]!;
  nations.set(id, { ...nation, treasury: (Number(nation.treasury) + 1) as typeof nation.treasury });
  return { ...snapshot, nations };
}
