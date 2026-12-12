import type { AiPostureRules } from "@bluewave/content-schema";

export const POSTURE_RULES: AiPostureRules = {
  sectionVersion: 1,
  rivalTensionFloor: 5,
  rivalResearchFields: ["GUNNERY", "FIRE_CONTROL", "TORPEDOES"],
  traitResearchFields: {
    technology_leader: ["FIRE_CONTROL", "RADAR_AND_ELECTRONICS"],
    attention_to_detail: ["DAMAGE_CONTROL"],
    kamikaze: ["TORPEDOES"],
  },
  shipPreferringTraits: ["global_naval_power", "efficient_shipbuilding"],
  provenance: {
    sourceStatus: "BALANCE_TARGET",
    confidence: "LOW",
    kind: "balance_adjustment",
    sources: [],
  },
};
