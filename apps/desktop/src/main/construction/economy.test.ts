import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CampaignState } from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { SaveStore } from "@bluewave/persistence";
import {
  DOCK_EXPANSION_BASE_DURATION_MONTHS,
  applyDockExpansionStep,
  builderDockRecord,
  constructionCapacityUtilization,
  dockExpansionDueUnits,
  dockExpansionEarliestCompletionMonth,
  dockExpansionEraStepForMonth,
  dockExpansionProjectFor,
  dockExpansionTotalUnits,
  nationalConstructionCapacity,
} from "@bluewave/phase-engine";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  clearCampaignSessionsForTest,
  getCampaignSession,
  registerCampaignSession,
} from "../campaignSessions.js";
import { compileProductionCampaignFromArtifact } from "../compiler.js";
import { toSaveableState } from "../saveHelpers.js";
import { loadShipBuildingContent } from "../shipBuildingContent.js";
import { constructionEconomy } from "./economy.js";
import { campaignMonthKey } from "./commandRecord.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "../../../../..");
const GENERATED_ARTIFACT = resolve(REPO_ROOT, "content", "generated", "1880");

describe("constructionEconomy dock/capacity readouts", () => {
  let saveRoot: string;

  beforeEach(() => {
    saveRoot = mkdtempSync(resolve(tmpdir(), "bw-desktop-economy-"));
  });

  afterEach(() => {
    rmSync(saveRoot, { recursive: true, force: true });
    clearCampaignSessionsForTest();
  });

  function registerProductionSession(sessionId: string, saveDir: string): CampaignState {
    const signal = new AbortController().signal;
    const collector = new DiagnosticCollector();
    const output = compileProductionCampaignFromArtifact(GENERATED_ARTIFACT, signal, collector);
    expect(collector.hasErrors).toBe(false);
    if (!output) throw new Error("production pack failed to compile");
    const state = toSaveableState(output.state);
    new SaveStore().save(state, saveDir);
    registerCampaignSession({
      sessionId,
      saveDir,
      playerSlotId: "uk",
      campaignSeed: "a".repeat(32),
      month: { month: 1, year: 1880 },
      state,
    });
    return state;
  }

  it("derives the dock size, cap, utilisation split and expansion figures from the engine", () => {
    registerProductionSession("s-economy", resolve(saveRoot, "save"));
    const record = getCampaignSession("s-economy")!;
    const economy = constructionEconomy(record);

    const monthId = campaignMonthKey(record);
    expect(monthId).toBe("1880-01");
    const content = loadShipBuildingContent();
    const dock = builderDockRecord(record.state.snapshot, "uk", content, monthId)!;
    const dockMaxMassKg = dock.maximumNewConstructionMassKg ?? 0;

    expect(dockMaxMassKg).toBeGreaterThan(0);
    expect(economy.dockMaxBuildDisplacementKg).toBe(dockMaxMassKg);

    const balance = content.environmentFor(monthId, "uk").constructionBalance;
    const capacity = nationalConstructionCapacity(balance, dockMaxMassKg);
    const util = constructionCapacityUtilization(record.state.snapshot, "uk", capacity);
    expect(economy.maxConcurrentConstructionMassKg).toBe(capacity.maxConcurrentMassKg);
    expect(economy.committedNewConstructionMassKg).toBe(util.committedMassKg);
    expect(economy.exemptNewConstructionMassKg).toBe(util.exemptMassKg);

    expect(economy.dockExpansionDurationMonths).toBe(DOCK_EXPANSION_BASE_DURATION_MONTHS);
    expect(economy.dockExpansionDurationMonths).toBe(12);
    expect(economy.dockExpansionNextStepKg).toBe(dockExpansionEraStepForMonth(monthId));
    expect(economy.dockExpansionNextStepKg).not.toBeNull();

    const step = dockExpansionEraStepForMonth(monthId)!;
    expect(economy.dockExpansionReadyMonth).toBe("1880-12");
    expect(economy.dockExpansionReadyMonth).toBe(
      dockExpansionEarliestCompletionMonth(
        dockExpansionProjectFor({
          projectId: "dock-expansion-preview",
          possessionId: "preview",
          authorizedMonth: monthId,
          stepKg: step,
          durationMonths: economy.dockExpansionDurationMonths,
        }),
      ),
    );
    const full = {
      maximumNewConstructionMassKg: dock.maximumNewConstructionMassKg!,
      maximumMajorRepairMassKg: dock.maximumMajorRepairMassKg!,
      maximumRebuildMassKg: dock.maximumRebuildMassKg!,
      maximumConversionMassKg: dock.maximumConversionMassKg!,
    };
    const afterKg = applyDockExpansionStep(full, step).maximumNewConstructionMassKg;
    const tree = economy.dockLimitAfterExpansionExplanation;
    expect(tree?.formulaId).toBe("dock_limit_after_expansion");
    expect(Number(tree?.result)).toBe(afterKg);
    expect(Number(tree?.result)).toBe(dockMaxMassKg + step);
    const previewProject = dockExpansionProjectFor({
      projectId: "dock-expansion-preview",
      possessionId: "preview",
      authorizedMonth: monthId,
      stepKg: step,
      durationMonths: economy.dockExpansionDurationMonths,
    });
    expect(Number(economy.dockExpansionPriceExplanation?.result)).toBe(
      dockExpansionTotalUnits(previewProject),
    );
    expect(Number(economy.dockExpansionInstalmentExplanation?.result)).toBe(
      dockExpansionDueUnits(previewProject),
    );
    expect(economy.dockExpansionPriceExplanation?.formulaId).toBe("dock_expansion_price");
    expect(economy.dockExpansionInstalmentExplanation?.formulaId).toBe("dock_expansion_instalment");
    expect(Object.keys(economy).sort()).toEqual(
      [
        "committedNewConstructionMassKg",
        "dockExpansionInstalmentExplanation",
        "dockExpansionPriceExplanation",
        "dockLimitAfterExpansionExplanation",
        "dockExpansionDurationMonths",
        "dockExpansionNextStepKg",
        "dockExpansionReadyMonth",
        "dockMaxBuildDisplacementKg",
        "dockPossessions",
        "exemptNewConstructionMassKg",
        "maxConcurrentConstructionMassKg",
        "monthlyAppropriation",
        "shipyardCapacity",
        "treasury",
      ].sort(),
    );
  });

  it("previews no ready month once the era has no expansion step", () => {
    registerProductionSession("s-no-step", resolve(saveRoot, "save"));
    const record = { ...getCampaignSession("s-no-step")!, month: { year: 1990, month: 1 } };
    const economy = constructionEconomy(record);
    expect(economy.dockExpansionNextStepKg).toBeNull();
    expect(economy.dockExpansionReadyMonth).toBeNull();
    expect(economy.dockLimitAfterExpansionExplanation).toBeUndefined();
    expect(economy.dockExpansionPriceExplanation).toBeUndefined();
    expect(economy.dockExpansionInstalmentExplanation).toBeUndefined();
  });

  it("carries the colony income the outlook credits once values exist, and omits it before", () => {
    registerProductionSession("s-colony", resolve(saveRoot, "save"));
    const record = getCampaignSession("s-colony")!;
    const rules = {
      baselineYear: 1880,
      startFactorBp: 10_000,
      slopeBpPerYear: 120,
      floorBp: 2_500,
    };
    const snapshot = record.state.snapshot;
    const bare = {
      ...record,
      state: {
        ...record.state,
        snapshot: { ...snapshot, world: { ...snapshot.world, possessions: [] } },
      },
    };
    expect(constructionEconomy(bare, { colonyIncome: rules }).colonyIncome).toBeUndefined();
    expect(constructionEconomy(record, { colonyIncome: rules }).colonyIncome).toBeGreaterThan(0);

    const valued = {
      ...record,
      state: {
        ...record.state,
        snapshot: {
          ...snapshot,
          world: {
            ...snapshot.world,
            possessions: [
              { id: "p-colony", nationId: "uk", areaId: "a-colony", colonyValueBp: SafeInt(500) },
            ],
          },
        },
      },
    };
    expect(constructionEconomy(valued).colonyIncome).toBeUndefined();
    expect(constructionEconomy(valued, { colonyIncome: rules }).colonyIncome).toBeGreaterThan(0);
  });

  it("lists the nation's ports ascending by id as the expansion targets", () => {
    registerProductionSession("s-ports", resolve(saveRoot, "save"));
    const record = getCampaignSession("s-ports")!;
    const economy = constructionEconomy(record);

    const expected = record.state.snapshot.world.ports
      .filter((port) => port.nationId === "uk")
      .map((port) => ({ id: port.id, name: port.name }))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    expect(economy.dockPossessions.length).toBeGreaterThan(0);
    expect(economy.dockPossessions).toEqual(expected);
    expect([...economy.dockPossessions].map((p) => p.id)).toEqual(
      [...economy.dockPossessions].map((p) => p.id).sort(),
    );
  });
});
