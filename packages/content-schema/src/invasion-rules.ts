import { Result, Schema, SchemaIssue } from "effect";

import { CONTENT_DECODE_OPTIONS } from "./decode.js";
import { ProvenanceSchema } from "./provenance.js";

const rangeNm = Schema.Finite.check(
  Schema.isInt(),
  Schema.isBetween({ minimum: 1, maximum: 40_000 }),
);
const modifierBp = Schema.Finite.check(
  Schema.isInt(),
  Schema.isBetween({ minimum: 0, maximum: 10_000 }),
);

export const InvasionModifierRulesSchema = Schema.Struct({
  amphibiousPerTechBp: modifierBp,
  globalNavalPowerBp: modifierBp,
  surpriseAttackBp: modifierBp,
  surpriseAttackWindowMonths: Schema.Finite.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 1, maximum: 120 }),
  ),
  blockadeReductionBp: modifierBp,
});

const bp = Schema.Finite.check(Schema.isInt(), Schema.isBetween({ minimum: 0, maximum: 10_000 }));
const weightBp = Schema.Finite.check(
  Schema.isInt(),
  Schema.isBetween({ minimum: 0, maximum: 100_000 }),
);

export const InvasionLaunchRulesSchema = Schema.Struct({
  baseBp: bp,
  marginSlopeBp: bp,
  amphibiousPerTechBp: bp,
  maxBp: bp,
  hullWeightBp: Schema.Record(Schema.NonEmptyString, weightBp),
  defaultHullWeightBp: weightBp,
});

export const SurpriseAttackRulesSchema = Schema.Struct({
  baseChanceBp: bp,
  repeatWarDiscountBp: bp,
  eraEndYear: Schema.Finite.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 1850, maximum: 2100 }),
  ),
  surprisedCrewBp: bp,
  strikeHullTypes: Schema.Array(Schema.NonEmptyString),
});

export const InvasionRulesSchema = Schema.Struct({
  sectionVersion: Schema.Literal(1),
  routeDistanceUnit: Schema.Literal("km"),
  defaultRangeNm: rangeNm,
  nationRangeNm: Schema.optional(Schema.Record(Schema.NonEmptyString, rangeNm)),
  modifiers: InvasionModifierRulesSchema,
  homeAreaProtected: Schema.Boolean,
  launch: Schema.optional(InvasionLaunchRulesSchema),
  surprise: Schema.optional(SurpriseAttackRulesSchema),
  provenance: ProvenanceSchema,
});

export type InvasionRules = typeof InvasionRulesSchema.Type;
export type InvasionLaunchRules = typeof InvasionLaunchRulesSchema.Type;
export type SurpriseAttackRules = typeof SurpriseAttackRulesSchema.Type;

export type InvasionRulesDecoded =
  | { readonly ok: true; readonly value: InvasionRules }
  | { readonly ok: false; readonly field: string; readonly message: string };

const formatter = SchemaIssue.makeFormatterStandardSchemaV1();

export function decodeInvasionRules(input: unknown): InvasionRulesDecoded {
  const result = Schema.decodeUnknownResult(InvasionRulesSchema, {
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
