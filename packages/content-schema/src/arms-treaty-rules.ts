import { Result, Schema, SchemaIssue } from "effect";

import { CONTENT_DECODE_OPTIONS } from "./decode.js";
import { GovernmentTypeSchema } from "./nation.js";
import { ProvenanceSchema } from "./provenance.js";

const int = Schema.Finite.check(Schema.isInt());
const basisPoints = int.check(Schema.isBetween({ minimum: 0, maximum: 10_000 }));

export const ArmsTreatyClassSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  hullTypes: Schema.Array(Schema.NonEmptyString).check(Schema.isMinLength(1)),
  maxDisplacementTonnes: int.check(Schema.isBetween({ minimum: 1, maximum: 200_000 })),
  maxCaliberMm: int.check(Schema.isBetween({ minimum: 1, maximum: 600 })),
});

export type ArmsTreatyClassRule = typeof ArmsTreatyClassSchema.Type;

export const ArmsTreatyRulesSchema = Schema.Struct({
  sectionVersion: Schema.Literal(1),
  conference: Schema.Struct({
    firstYear: int.check(Schema.isBetween({ minimum: 1880, maximum: 1970 })),
    tensionFloor: int.check(Schema.isBetween({ minimum: 0, maximum: 10 })),
    chanceBp: basisPoints,
  }),
  durationMonths: int.check(Schema.isBetween({ minimum: 1, maximum: 600 })),
  classes: Schema.Array(ArmsTreatyClassSchema).check(Schema.isMinLength(1)),
  quota: Schema.Struct({
    headroomBp: int.check(Schema.isBetween({ minimum: 10_000, maximum: 30_000 })),
    floorTonnes: int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 })),
  }),
  salvageBp: basisPoints,
  cheating: Schema.Struct({
    displacementBp: basisPoints,
    forbiddenGovernments: Schema.Array(GovernmentTypeSchema),
    detectionBp: basisPoints,
    scandalTension: int.check(Schema.isBetween({ minimum: 0, maximum: 10 })),
    scandalPrestige: int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
  }),
  provenance: ProvenanceSchema,
}).check(
  Schema.makeFilter((rules) => {
    const seenHulls = new Set<string>();
    const seenIds = new Set<string>();
    for (const rule of rules.classes) {
      if (seenIds.has(rule.id)) return `class '${rule.id}' is declared twice`;
      seenIds.add(rule.id);
      for (const hull of rule.hullTypes) {
        if (seenHulls.has(hull)) return `hull type '${hull}' belongs to more than one class`;
        seenHulls.add(hull);
      }
    }
    return undefined;
  }),
);

export type ArmsTreatyRules = typeof ArmsTreatyRulesSchema.Type;

export type ArmsTreatyRulesDecoded =
  | { readonly ok: true; readonly value: ArmsTreatyRules }
  | { readonly ok: false; readonly field: string; readonly message: string };

const formatter = SchemaIssue.makeFormatterStandardSchemaV1();

export function decodeArmsTreatyRules(input: unknown): ArmsTreatyRulesDecoded {
  const result = Schema.decodeUnknownResult(ArmsTreatyRulesSchema, {
    ...CONTENT_DECODE_OPTIONS,
    errors: "all",
  })(input);
  if (Result.isSuccess(result)) return { ok: true, value: result.success };
  const [first] = formatter(result.failure.issue).issues;
  const path = (first?.path ?? []).filter(
    (key): key is string | number => typeof key === "string" || typeof key === "number",
  );
  return {
    ok: false,
    field: path.length > 0 ? path.join(".") : "(root)",
    message: first?.message ?? "is invalid",
  };
}
