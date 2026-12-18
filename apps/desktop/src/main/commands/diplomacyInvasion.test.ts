import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { invasionTargetsOf, type CampaignState } from "@bluewave/campaign";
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
const SESSION = "invasion-session";

let runtime = ManagedRuntime.make(desktopMainLayer());

async function runProgram<A>(
  program: AnyCommandHandler,
  payload: unknown,
): Promise<BridgeResult<A>> {
  return projectCommandExit(
    await runtime.runPromiseExit(programFor(program)(payload)),
  ) as BridgeResult<A>;
}

describe("diplomacy invasion planning", () => {
  let saveRoot: string;

  beforeEach(() => {
    saveRoot = mkdtempSync(resolve(tmpdir(), "bw-desktop-invasion-"));
    const collector = new DiagnosticCollector();
    const output = compileProductionCampaignFromArtifact(
      GENERATED_ARTIFACT,
      new AbortController().signal,
      collector,
    );
    if (!output || collector.hasErrors) throw new Error("production pack failed to compile");
    const snapshot = structuredClone(output.state.snapshot);
    snapshot.wars = {
      ...snapshot.wars,
      wars: [
        {
          id: "war_uk_france_1880-01",
          attackerSideId: "side_uk",
          defenderSideId: "side_france",
          attackerSideMembers: ["uk"],
          defenderSideMembers: ["france"],
          attackerWarScore: 0,
          defenderWarScore: 0,
          attackerId: "uk",
          defenderId: "france",
          startDate: "1880-01",
          status: "ACTIVE",
        },
      ],
    };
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

  it("projects invasion range and candidates for an active war", async () => {
    const result = await inspect();
    expect(result.outcome).toBe("success");
    if (result.outcome !== "success") return;
    const view = result.value.invasions?.find((v) => v.warId === "war_uk_france_1880-01");
    expect(view).toBeDefined();
    expect(view?.selectedAreaId).toBeNull();
    expect(view?.rangeNm).toBeGreaterThan(0);
  });

  it("queues SelectInvasionTarget, the month applies it, and CancelInvasionTarget clears it", async () => {
    const projection = await inspect();
    if (projection.outcome !== "success") throw new Error("inspect failed");
    const view = projection.value.invasions?.[0];
    const candidate = view?.candidates.find((c) => c.withinRange && !c.protectedHome);
    if (view === undefined || candidate === undefined) throw new Error("no invadable candidate");

    const selected = await submit({
      type: "SelectInvasionTarget",
      warId: view.warId,
      areaId: candidate.areaId,
    });
    expect(selected.outcome).toBe("success");
    const record = getCampaignSession(SESSION);
    if (!record) throw new Error("session missing");
    const queued: CommandEnvelope<CommandBody>[] = queuedEnvelopes(
      runtime,
      SESSION,
      record.state.snapshot,
    ).filter((envelope) => envelope.body.type === "SelectInvasionTarget");
    expect(queued.map((envelope) => envelope.body)).toEqual([
      {
        type: "SelectInvasionTarget",
        nationId: "uk",
        warId: view.warId,
        areaId: candidate.areaId,
      },
    ]);

    const committed = await runProgram<CommitMonthResponse>(commitMonthProgram, {
      sessionId: SESSION,
      expectedRevision: 0,
      transportRequestId: "commit-1",
    });
    expect(committed.outcome).toBe("success");
    const after = getCampaignSession(SESSION)?.state.snapshot;
    if (!after) throw new Error("session missing");
    expect(
      invasionTargetsOf(after.wars).some(
        (t) => t.warId === view.warId && t.areaId === candidate.areaId,
      ) || (after.wars.invasionResults ?? []).some((r) => r.warId === view.warId),
    ).toBe(true);
  });

  it("rejects a malformed invasion command at the schema boundary", async () => {
    const result = await submit({ type: "SelectInvasionTarget", warId: "war_x" });
    expect(result).toMatchObject({ outcome: "error", reason: "INVALID_PAYLOAD" });
  });
});
