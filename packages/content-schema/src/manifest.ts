import { Schema } from "effect";

import { ProvenanceSchema } from "./provenance.js";

export const PackManifestSchema = Schema.Struct({
  name: Schema.NonEmptyString,
  version: Schema.NonEmptyString,
  type: Schema.Literals(["production", "fixture", "mod"]),
  files: Schema.optional(Schema.Record(Schema.String, Schema.Array(Schema.String))),
  shipBuilding: Schema.optional(Schema.Record(Schema.String, Schema.Array(Schema.String))),
  dependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
});

export const RulesetManifestSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  name: Schema.NonEmptyString,
  version: Schema.NonEmptyString,
  prestige: Schema.optional(Schema.Unknown),
  presence: Schema.optional(Schema.Unknown),
  battleOffers: Schema.optional(Schema.Unknown),
  fleetManagement: Schema.optional(Schema.Unknown),
  gunnery: Schema.optional(Schema.Unknown),
  missiles: Schema.optional(Schema.Unknown),
  navigation: Schema.optional(Schema.Unknown),
  terrain: Schema.optional(Schema.Unknown),
  tensionDrift: Schema.optional(Schema.Unknown),
  fleetMorale: Schema.optional(Schema.Unknown),
  fuelShortage: Schema.optional(Schema.Unknown),
  tradeProtection: Schema.optional(Schema.Unknown),
  unrest: Schema.optional(Schema.Unknown),
  baseGrowth: Schema.optional(Schema.Unknown),
  researchReturns: Schema.optional(Schema.Unknown),
  colonyIncome: Schema.optional(Schema.Unknown),
  peaceBehaviour: Schema.optional(Schema.Unknown),
  warDeclaration: Schema.optional(Schema.Unknown),
  aiPosture: Schema.optional(Schema.Unknown),
  invasion: Schema.optional(Schema.Unknown),
  armsTreaty: Schema.optional(Schema.Unknown),
  eventResolution: Schema.optional(Schema.Unknown),
  provenance: Schema.optional(ProvenanceSchema),
});

export interface ContentPack {
  manifest: PackManifest;
  rulesets: RulesetManifest[];
  nations: Nation[];
  areas: Area[];
  routes: RouteEdge[];
  possessions: Possession[];
  ports: Port[];
  technologies: TechnologyPrerequisite[];
}

export type PackManifest = typeof PackManifestSchema.Type;
export type RulesetManifest = typeof RulesetManifestSchema.Type;

import type { Nation } from "./nation.js";
import type { Area } from "./area.js";
import type { RouteEdge } from "./route.js";
import type { Possession } from "./possession.js";
import type { Port } from "./port.js";
import type { TechnologyPrerequisite } from "./technology.js";
