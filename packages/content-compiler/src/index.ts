import type {
  CompiledPartModel,
  CompiledTerrain,
  ContentPack,
  PresentationContent,
  UiCatalogue,
} from "@bluewave/content-schema";
import type { DiagnosticCollector } from "@bluewave/diagnostics";

export interface CompilerInput {
  manifestPath: string;
  contentDir: string;
  fileContents?: Readonly<Record<string, string>>;
  fileReadFailures?: Readonly<Record<string, string>>;
  documents?: Readonly<Record<string, unknown>>;
  rulesetFiles: string[];
  countryFiles: string[];
  areaFiles: string[];
  routeFiles: string[];
  possessionFiles: string[];
  portFiles: string[];
  technologyFiles: string[];
  shipComponentFiles?: string[];
  propulsionPlantFiles?: string[];
  hullFormFiles?: string[];
  shipBalanceFiles?: string[];
  gunFamilyFiles?: string[];
  gunModelFiles?: string[];
  gunMountFiles?: string[];
  ammunitionFiles?: string[];
  navalProfileFiles?: string[];
  referenceDesignFiles?: string[];
  partFiles?: string[];
  slotTemplateFiles?: string[];
  platformFiles?: string[];
  shipTypeFiles?: string[];
  designLoadoutFiles?: string[];
  fleetFiles?: string[];
  economyFiles?: string[];
  constructionFiles?: string[];
  diplomacyFiles?: string[];
  researchFiles?: string[];
  designFiles?: string[];
  divisionFiles?: string[];
  officerFiles?: string[];
  eventFiles?: string[];
  constructionEventFiles?: string[];
  presentationFiles?: string[];
  terrainFiles?: string[];
  uiFiles?: string[];
}

export interface ShipBuildingCatalogue {
  components: readonly unknown[];
  plants: readonly unknown[];
  hullForms: readonly unknown[];
  balance: unknown;
  navalProfiles: readonly unknown[];
  armament: {
    gunFamilies: readonly unknown[];
    gunModels: readonly unknown[];
    gunMounts: readonly unknown[];
    ammunition: readonly unknown[];
  };
  referenceDesigns: readonly unknown[];
  partModel?: CompiledPartModel;
  designLoadouts?: readonly unknown[];
}

export interface CampaignCollections {
  fleets: readonly unknown[];
  economies: readonly unknown[];
  constructions: readonly unknown[];
  diplomacy: readonly unknown[];
  research: readonly unknown[];
  designs: readonly unknown[];
  divisions?: readonly unknown[];
  officers?: readonly unknown[];
  events?: readonly unknown[];
  constructionEvents?: readonly unknown[];
}

export interface ContentBundle {
  generatedBy: string;
  manifest: unknown;
  rulesets: readonly unknown[];
  nations: readonly unknown[];
  areas: readonly unknown[];
  routes: readonly unknown[];
  possessions: readonly unknown[];
  ports: readonly unknown[];
  technologies: readonly unknown[];
  shipBuilding?: ShipBuildingCatalogue;
  campaign?: CampaignCollections;
  presentation?: PresentationContent;
  ui?: UiCatalogue;
}

export interface CompilerOutput {
  pack: ContentPack;
  rawHash: string;
  envelopeHash: string;
  bundle: ContentBundle;
  contentVersion: string;
  terrain?: CompiledTerrain;
}

export interface CompilerStage<I, O> {
  name: string;
  run(input: I, signal: AbortSignal, collector: DiagnosticCollector): O | undefined;
}

export { Compiler } from "./compiler.js";
export {
  BUNDLE_GENERATED_BY,
  CompileStage,
  contentPackFromArtifact,
  type ContentPackArtifact,
} from "./stages/compile.js";
export { FlattenStage } from "./stages/flatten.js";
export { NormalizeStage } from "./stages/normalize.js";
export { ParseStage } from "./stages/parse.js";
export { ValidateStage } from "./stages/validate.js";
export {
  CONFIDENCE_LEVELS,
  collectProvenanceLocations,
  countConfidence,
  type CollectionConfidence,
  type ConfidenceCounts,
  type ConfidenceLevel,
  type ConfidenceReport,
  type ProvenanceLocation,
} from "./confidence.js";
export {
  PLACEHOLDER_SOURCE_STATUS,
  checkPlaceholderGate,
  collectPlaceholders,
  type PlaceholderAllowlistEntry,
  type PlaceholderGateResult,
  type PlaceholderViolation,
} from "./releaseGate.js";
export { safePath } from "./safePath.js";
export { battleOffersFromRulesets } from "./battleOfferRules.js";
export { fleetMoraleFromRulesets } from "./fleetMoraleRules.js";
export { fuelShortageFromRulesets } from "./fuelShortageRules.js";
export { tradeProtectionFromRulesets } from "./tradeProtectionRules.js";
export { unrestFromRulesets } from "./unrestRules.js";
export { baseGrowthFromRulesets } from "./baseGrowthRules.js";
export { researchReturnsFromRulesets } from "./researchReturnsRules.js";
export { colonyIncomeFromRulesets } from "./colonyIncomeRules.js";
export { tensionDriftFromRulesets } from "./tensionDriftRules.js";
export { peaceBehaviourFromRulesets } from "./peaceBehaviourRules.js";
export { aiPostureFromRulesets } from "./aiPostureRules.js";
export { warDeclarationFromRulesets } from "./warDeclarationRules.js";
export { armsTreatyFromRulesets } from "./armsTreatyRules.js";
export { invasionFromRulesets } from "./invasionRules.js";
export { eventResolutionFromRulesets } from "./eventResolutionRules.js";
export { gunneryFromRulesets } from "./gunneryRules.js";
export { missilesFromRulesets } from "./missilesRules.js";
export { navigationFromRulesets } from "./navigationRules.js";
export { fleetManagementFromRulesets } from "./fleetManagementRules.js";
export { presenceFromRulesets, type PresenceValues } from "./presenceRules.js";
export { discoverShipBuildingFiles, type ShipBuildingFileGroups } from "./shipBuildingDiscovery.js";
export { buildFullSurfaceInput } from "./fullSurface.js";
export {
  CONTENT_MODULE_EXTENSION,
  isContentModulePath,
  loadContentModule,
  type ContentModuleLoad,
} from "./contentModule.js";
export {
  TERRAIN_ARTIFACT_FILENAME,
  buildTerrainArtifact,
  verifyTerrainArtifact,
  type TerrainArtifact,
  type TerrainEnvelope,
  type TerrainVerification,
} from "./terrainArtifact.js";
export {
  CONTENT_ARTIFACT_FILENAME,
  CONTENT_BUNDLE_ARTIFACT_KIND,
  CONTENT_BUNDLE_COMPATIBILITY_VERSION,
  CONTENT_BUNDLE_MANIFEST_VERSION,
  CONTENT_LOCK_FILENAME,
  CONTENT_MANIFEST_FILENAME,
  buildContentBundleArtifact,
  verifyContentBundleArtifact,
  verifyContentLock,
  writeContentBundleArtifact,
  type ContentBundleArtifact,
  type ContentBundleManifest,
  type ContentBundleVerification,
  type ContentLock,
  type ContentLockMode,
  type ContentLockVerification,
} from "./artifact.js";
