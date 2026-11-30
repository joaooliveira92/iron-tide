import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { submarinePolicyOf, type CampaignState } from "@bluewave/campaign";
import type { CommandBody, CommandEnvelope } from "@bluewave/commands";
import { createEnvelope } from "@bluewave/deterministic";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { SaveStore } from "@bluewave/persistence";
import type { CommitMonthResponse } from "@bluewave/campaign-engine";
import { ManagedRuntime } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import type { BridgeResult } from "../../shared/bridge-contract.js";
import type {
  DiplomacyCommandOutcome,
  DiplomacyScreenProjection,
} from "../../shared/diplomacy-contract.js";
import {
  clearCampaignSessionsForTest,
  getCampaignSession,
  registerCampaignSession,
} from "../campaignSessions.js";
import { compileProductionCampaignFromArtifact } from "../compiler.js";
import { programFor, queuedEnvelopes, type AnyCommandHandler } from "../commandProgramFixtures.js";
import { projectCommandExit } from "../runtime/bridgeResult.js";
import { desktopMainLayer } from "../runtime/desktopMainLayer.js";
import { toSaveableState } from "../saveHelpers.js";
import { commitMonthProgram } from "./commitMonth.js";
import {
  inspectDiplomacyScreenProgram,
  submitDiplomacyCommandProgram,
} from "./diplomacyCommands.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const GENERATED_ARTIFACT = resolve(__dirname, "../../../../..", "content", "generated", "1880");
const SESSION = "submarine-policy-session";

let runtime = ManagedRuntime.make(desktopMainLayer());

async function runProgram<A>(
  program: AnyCommandHandler,
  payload: unknown,
): Promise<BridgeResult<A>> {
  return projectCommandExit(
    await runtime.runPromiseExit(programFor(program)(payload)),
  ) as BridgeResult<A>;
}

describe("diplomacy submarine warfare policy", () => {
  let saveRoot: string;

  beforeEach(() => {
    saveRoot = mkdtempSync(resolve(tmpdir(), "bw-desktop-submarine-policy-"));
    const collector = new DiagnosticCollector();
    const output = compileProductionCampaignFromArtifact(
      GENERATED_ARTIFACT,
      new AbortController().signal,
      collector,
    );
    if (!output || collector.hasErrors) throw new Error("production pack failed to compile");
    const snapshot = structuredClone(output.state.snapshot);
    const state: CampaignState = {
      snapshot,
      envelope: createEnvelope("campaign-snapshot", snapshot.compatibilityVersion, snapshot),
      rawHash: "",
    };
    const saveable = toSaveableState(state);
    const saveDir = resolve(saveRoot, "save");
    new SaveStore().save(saveable, saveDir);
    registerCampaignSession({
      sessionId: SESSION,
      saveDir,
      playerSlotId: "uk",
      campaignSeed: "a".repeat(32),
      month: { month: 1, year: 1880 },
      state: saveable,
    });
  });

  afterEach(() => {
    rmSync(saveRoot, { recursive: true, force: true });
    clearCampaignSessionsForTest();
    void runtime.dispose();
    runtime = ManagedRuntime.make(desktopMainLayer());
  });

  const submit = (command: unknown, transportRequestId = "req-1") =>
    runProgram<DiplomacyCommandOutcome>(submitDiplomacyCommandProgram, {
      sessionId: SESSION,
      expectedRevision: 0,
      transportRequestId,
      command,
    });

  const inspect = () =>
    runProgram<DiplomacyScreenProjection>(inspectDiplomacyScreenProgram, SESSION);

  it("projects the default PRIZE_RULES policy before any order", async () => {
    const result = await inspect();
    expect(result.outcome).toBe("success");
    if (result.outcome !== "success") return;
    expect(result.value.submarinePolicy).toBe("PRIZE_RULES");
  });

  it("queues SetSubmarinePolicy for the player nation and the next turn applies it", async () => {
    const result = await submit({ type: "SetSubmarinePolicy", policy: "UNRESTRICTED" });
    expect(result.outcome).toBe("success");
    if (result.outcome !== "success") return;
    expect(result.value.bodyType).toBe("SetSubmarinePolicy");

    const record = getCampaignSession(SESSION);
    if (!record) throw new Error("session missing");
    const queued: CommandEnvelope<CommandBody>[] = queuedEnvelopes(
      runtime,
      SESSION,
      record.state.snapshot,
    ).filter((envelope) => envelope.body.type === "SetSubmarinePolicy");
    expect(queued.map((envelope) => envelope.body)).toEqual([
      { type: "SetSubmarinePolicy", nationId: "uk", policy: "UNRESTRICTED" },
    ]);

    const committed = await runProgram<CommitMonthResponse>(commitMonthProgram, {
      sessionId: SESSION,
      expectedRevision: 0,
      transportRequestId: "commit-1",
    });
    expect(committed.outcome).toBe("success");
    const after = getCampaignSession(SESSION);
    expect(after?.state.snapshot.nations.get("uk")?.submarinePolicy).toBe("UNRESTRICTED");

    const projection = await inspect();
    expect(projection.outcome).toBe("success");
    if (projection.outcome !== "success") return;
    expect(projection.value.submarinePolicy).toBe("UNRESTRICTED");
  });

  it.each([
    { sequence: ["UNRESTRICTED", "PRIZE_RULES", "UNRESTRICTED"], expected: "UNRESTRICTED" },
    { sequence: ["UNRESTRICTED", "PRIZE_RULES"], expected: "PRIZE_RULES" },
  ] as const)(
    "applies the last of $sequence chosen in one turn",
    async ({ sequence, expected }) => {
      for (const [index, policy] of sequence.entries()) {
        const result = await submit({ type: "SetSubmarinePolicy", policy }, `req-${index + 1}`);
        expect(result.outcome).toBe("success");
      }

      const committed = await runProgram<CommitMonthResponse>(commitMonthProgram, {
        sessionId: SESSION,
        expectedRevision: 0,
        transportRequestId: "commit-1",
      });
      expect(committed.outcome).toBe("success");
      const uk = getCampaignSession(SESSION)?.state.snapshot.nations.get("uk");
      if (!uk) throw new Error("uk missing");
      expect(submarinePolicyOf(uk)).toBe(expected);
    },
  );

  it("rejects an unknown policy at the schema boundary", async () => {
    const result = await submit({ type: "SetSubmarinePolicy", policy: "SINK_ON_SIGHT" });
    expect(result).toMatchObject({ outcome: "error", reason: "INVALID_PAYLOAD" });
  });
});
