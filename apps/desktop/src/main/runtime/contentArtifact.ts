import type {
  BattleOfferRules,
  FleetManagementRules,
  FleetMoraleRules,
  FuelShortageRules,
  GunneryRules,
  MissilesRules,
  PeaceBehaviourRules,
  TradeProtectionRules,
  TensionDriftRules,
  WarDeclarationRules,
  AiPostureRules,
  ArmsTreatyRules,
  InvasionRules,
  UnrestRules,
  BaseGrowthRules,
  ResearchReturnsRules,
  ColonyIncomeRules,
} from "@bluewave/content-schema";
import type { LegacyFleetInput } from "@bluewave/campaign";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import type { EventEngineContent } from "@bluewave/phase-engine";
import type { ShipBuildingContent, ShipBuildingData } from "@bluewave/ship-design";
import { Context, Effect, Layer } from "effect";
import type {
  DrawingBoardContentDto,
  PresentationContentDto,
  UiCatalogueDto,
} from "../../shared/content-contract.js";
import { loadBattleMinefields, type BattleMinefieldsByArea } from "../battleMinefields.js";
import { loadBattleTerrain, type BattleTerrainByArea } from "../battleTerrain.js";
import { compileProductionCampaignFromArtifact } from "../compiler.js";
import { ContentArtifactError } from "../contentArtifact.js";
import { resolveGeneratedContentDir } from "../contentPack.js";
import { loadPresentationContent } from "../presentationContent.js";
import { loadUiCatalogue } from "../uiCatalogue.js";
import {
  armamentContentHash,
  loadBattleOfferRules,
  loadFleetManagementRules,
  loadGunneryRules,
  loadMissilesRules,
  loadShipBuildingContent,
  loadShipBuildingData,
  loadConstructionEvents,
  type ConstructionEventRules,
  loadEventContent,
  loadFleetMoraleRules,
  loadFuelShortageRules,
  loadUnrestRules,
  loadBaseGrowthRules,
  loadResearchReturnsRules,
  loadColonyIncomeRules,
  loadPeaceBehaviourRules,
  loadTensionDriftRules,
  loadTradeProtectionRules,
  loadWarDeclarationRules,
  loadAiPostureRules,
  loadInvasionRules,
  loadArmsTreatyRules,
  shipBuildingContentHash,
} from "../shipBuildingContent.js";
import { CommandFailed } from "./commandError.js";

export type CompiledCampaign = NonNullable<
  ReturnType<typeof compileProductionCampaignFromArtifact>
>;

function contentUnavailable(error: unknown): CommandFailed {
  if (ContentArtifactError.is(error)) {
    return new CommandFailed({ reason: error.code, diagnostics: [error.message] });
  }
  return new CommandFailed({
    reason: "CONTENT_UNAVAILABLE",
    diagnostics: [error instanceof Error ? error.message : String(error)],
  });
}

export class ContentArtifact extends Context.Service<
  ContentArtifact,
  {
    readonly compileProductionCampaign: (
      campaignStart?: {
        readonly startYear: number;
        readonly startMonth: number;
      },
      legacyFleet?: LegacyFleetInput,
    ) => Effect.Effect<CompiledCampaign, CommandFailed>;
    readonly loadDrawingBoardCatalogue: () => Effect.Effect<
      DrawingBoardContentDto["catalogue"],
      CommandFailed
    >;
    readonly loadShipBuildingContent: () => Effect.Effect<ShipBuildingContent, CommandFailed>;
    readonly loadBattleOfferRules: () => Effect.Effect<BattleOfferRules | undefined, CommandFailed>;
    readonly loadFleetManagementRules: () => Effect.Effect<
      FleetManagementRules | undefined,
      CommandFailed
    >;
    readonly loadGunneryRules: () => Effect.Effect<GunneryRules | undefined, CommandFailed>;
    readonly loadMissilesRules: () => Effect.Effect<MissilesRules | undefined, CommandFailed>;
    readonly loadBattleTerrain: () => Effect.Effect<BattleTerrainByArea | undefined, CommandFailed>;
    readonly loadBattleMinefields: () => Effect.Effect<
      BattleMinefieldsByArea | undefined,
      CommandFailed
    >;
    readonly loadFleetMoraleRules: () => Effect.Effect<FleetMoraleRules | undefined, CommandFailed>;
    readonly loadFuelShortageRules: () => Effect.Effect<
      FuelShortageRules | undefined,
      CommandFailed
    >;
    readonly loadTradeProtectionRules: () => Effect.Effect<
      TradeProtectionRules | undefined,
      CommandFailed
    >;
    readonly loadUnrestRules: () => Effect.Effect<UnrestRules | undefined, CommandFailed>;
    readonly loadBaseGrowthRules: () => Effect.Effect<BaseGrowthRules | undefined, CommandFailed>;
    readonly loadResearchReturnsRules: () => Effect.Effect<
      ResearchReturnsRules | undefined,
      CommandFailed
    >;
    readonly loadColonyIncomeRules: () => Effect.Effect<
      ColonyIncomeRules | undefined,
      CommandFailed
    >;
    readonly loadTensionDriftRules: () => Effect.Effect<
      TensionDriftRules | undefined,
      CommandFailed
    >;
    readonly loadPeaceBehaviourRules: () => Effect.Effect<
      PeaceBehaviourRules | undefined,
      CommandFailed
    >;
    readonly loadWarDeclarationRules: () => Effect.Effect<
      WarDeclarationRules | undefined,
      CommandFailed
    >;
    readonly loadAiPostureRules: () => Effect.Effect<AiPostureRules | undefined, CommandFailed>;
    readonly loadInvasionRules: () => Effect.Effect<InvasionRules | undefined, CommandFailed>;
    readonly loadArmsTreatyRules: () => Effect.Effect<ArmsTreatyRules | undefined, CommandFailed>;
    readonly loadEventContent: () => Effect.Effect<EventEngineContent | undefined, CommandFailed>;
    readonly loadConstructionEvents: () => Effect.Effect<
      ConstructionEventRules | undefined,
      CommandFailed
    >;
    readonly loadShipBuildingData: () => Effect.Effect<ShipBuildingData, CommandFailed>;
    readonly shipBuildingContentHash: () => Effect.Effect<string, CommandFailed>;
    readonly armamentContentHash: () => Effect.Effect<string, CommandFailed>;
    readonly loadPresentationContent: () => Effect.Effect<PresentationContentDto, CommandFailed>;
    readonly loadUiCatalogue: () => Effect.Effect<UiCatalogueDto, CommandFailed>;
  }
>()("bluewave/desktop/ContentArtifact") {}

export function contentArtifactLayer(
  artifactDir: string = resolveGeneratedContentDir(),
): Layer.Layer<ContentArtifact> {
  return Layer.succeed(ContentArtifact, {
    compileProductionCampaign: (campaignStart, legacyFleet) =>
      Effect.gen(function* () {
        const collector = new DiagnosticCollector();
        const signal = new AbortController().signal;
        const output = yield* Effect.try({
          try: () =>
            compileProductionCampaignFromArtifact(
              artifactDir,
              signal,
              collector,
              campaignStart,
              legacyFleet,
            ),
          catch: (error) =>
            new CommandFailed({
              reason: "COMPILE_FAILED",
              diagnostics: [error instanceof Error ? error.message : String(error)],
            }),
        });
        if (!output || collector.hasErrors) {
          return yield* new CommandFailed({
            reason: "COMPILE_FAILED",
            diagnostics: collector.all.map((diagnostic) => diagnostic.message),
          });
        }
        return output;
      }),
    loadDrawingBoardCatalogue: () =>
      Effect.try({ try: () => loadShipBuildingData(), catch: contentUnavailable }),
    loadShipBuildingContent: () =>
      Effect.try({ try: () => loadShipBuildingContent(), catch: contentUnavailable }),
    loadBattleOfferRules: () =>
      Effect.try({ try: () => loadBattleOfferRules(), catch: contentUnavailable }),
    loadFleetManagementRules: () =>
      Effect.try({ try: () => loadFleetManagementRules(), catch: contentUnavailable }),
    loadGunneryRules: () =>
      Effect.try({ try: () => loadGunneryRules(), catch: contentUnavailable }),
    loadMissilesRules: () =>
      Effect.try({ try: () => loadMissilesRules(), catch: contentUnavailable }),
    loadBattleTerrain: () =>
      Effect.try({ try: () => loadBattleTerrain(), catch: contentUnavailable }),
    loadBattleMinefields: () =>
      Effect.try({ try: () => loadBattleMinefields(), catch: contentUnavailable }),
    loadFleetMoraleRules: () =>
      Effect.try({ try: () => loadFleetMoraleRules(), catch: contentUnavailable }),
    loadFuelShortageRules: () =>
      Effect.try({ try: () => loadFuelShortageRules(), catch: contentUnavailable }),
    loadTradeProtectionRules: () =>
      Effect.try({ try: () => loadTradeProtectionRules(), catch: contentUnavailable }),
    loadUnrestRules: () => Effect.try({ try: () => loadUnrestRules(), catch: contentUnavailable }),
    loadBaseGrowthRules: () =>
      Effect.try({ try: () => loadBaseGrowthRules(), catch: contentUnavailable }),
    loadResearchReturnsRules: () =>
      Effect.try({ try: () => loadResearchReturnsRules(), catch: contentUnavailable }),
    loadColonyIncomeRules: () =>
      Effect.try({ try: () => loadColonyIncomeRules(), catch: contentUnavailable }),
    loadTensionDriftRules: () =>
      Effect.try({ try: () => loadTensionDriftRules(), catch: contentUnavailable }),
    loadPeaceBehaviourRules: () =>
      Effect.try({ try: () => loadPeaceBehaviourRules(), catch: contentUnavailable }),
    loadWarDeclarationRules: () =>
      Effect.try({ try: () => loadWarDeclarationRules(), catch: contentUnavailable }),
    loadAiPostureRules: () =>
      Effect.try({ try: () => loadAiPostureRules(), catch: contentUnavailable }),
    loadArmsTreatyRules: () =>
      Effect.try({ try: () => loadArmsTreatyRules(), catch: contentUnavailable }),
    loadInvasionRules: () =>
      Effect.try({ try: () => loadInvasionRules(), catch: contentUnavailable }),
    loadEventContent: () =>
      Effect.try({ try: () => loadEventContent(), catch: contentUnavailable }),
    loadConstructionEvents: () =>
      Effect.try({ try: () => loadConstructionEvents(), catch: contentUnavailable }),
    loadShipBuildingData: () =>
      Effect.try({ try: () => loadShipBuildingData(), catch: contentUnavailable }),
    shipBuildingContentHash: () =>
      Effect.try({ try: () => shipBuildingContentHash(), catch: contentUnavailable }),
    armamentContentHash: () =>
      Effect.try({ try: () => armamentContentHash(), catch: contentUnavailable }),
    loadPresentationContent: () =>
      Effect.try({ try: () => loadPresentationContent(), catch: contentUnavailable }),
    loadUiCatalogue: () => Effect.try({ try: () => loadUiCatalogue(), catch: contentUnavailable }),
  });
}
