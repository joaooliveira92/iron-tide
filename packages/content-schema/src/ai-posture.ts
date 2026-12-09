import { Result, Schema, SchemaIssue } from "effect";

import { CONTENT_DECODE_OPTIONS } from "./decode.js";
import { NATION_TRAIT_IDS, NationTraitSchema, type NationTrait } from "./nation.js";
import { ProvenanceSchema } from "./provenance.js";
import { CANONICAL_RESEARCH_FIELD_IDS } from "./research-fields.js";

const ResearchFieldIdSchema = Schema.Literals(CANONICAL_RESEARCH_FIELD_IDS);

const FieldListSchema = Schema.Array(ResearchFieldIdSchema);

const OptionalFieldList = Schema.optionalKey(FieldListSchema);

const TraitResearchFieldsSchema = Schema.Struct(
  Object.fromEntries(NATION_TRAIT_IDS.map((trait) => [trait, OptionalFieldList])) as {
    readonly [K in NationTrait]: typeof OptionalFieldList;
  },
);

export const AiPostureRulesSchema = Schema.Struct({
  sectionVersion: Schema.Literal(1),
  rivalTensionFloor: Schema.Finite.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 1, maximum: 10 }),
  ),
  rivalResearchFields: Schema.Array(ResearchFieldIdSchema),
  traitResearchFields: TraitResearchFieldsSchema,
  shipPreferringTraits: Schema.optional(Schema.Array(NationTraitSchema)),
  provenance: ProvenanceSchema,
});

export type AiPostureRules = typeof AiPostureRulesSchema.Type;

export type AiPostureRulesDecoded =
  | { readonly ok: true; readonly value: AiPostureRules }
  | { readonly ok: false; readonly field: string; readonly message: string };

const formatter = SchemaIssue.makeFormatterStandardSchemaV1();

export function decodeAiPostureRules(input: unknown): AiPostureRulesDecoded {
  const result = Schema.decodeUnknownResult(AiPostureRulesSchema, {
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
    field: path.length > 0 ? String(path[0]) : "(root)",
    message: first?.message ?? "is invalid",
  };
}
