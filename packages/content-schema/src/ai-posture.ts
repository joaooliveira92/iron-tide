import { Result, Schema, SchemaIssue } from "effect";

import { CONTENT_DECODE_OPTIONS } from "./decode.js";
import { NationTraitSchema } from "./nation.js";
import { ProvenanceSchema } from "./provenance.js";
import { CANONICAL_RESEARCH_FIELD_IDS } from "./research-fields.js";

const ResearchFieldIdSchema = Schema.Literals(CANONICAL_RESEARCH_FIELD_IDS);

const FieldListSchema = Schema.Array(ResearchFieldIdSchema);

const TraitResearchFieldsSchema = Schema.Struct({
  efficient_shipbuilding: Schema.optionalKey(FieldListSchema),
  undeveloped_shipbuilding: Schema.optionalKey(FieldListSchema),
  global_naval_power: Schema.optionalKey(FieldListSchema),
  cautious: Schema.optionalKey(FieldListSchema),
  poor_education: Schema.optionalKey(FieldListSchema),
  surprise_attack: Schema.optionalKey(FieldListSchema),
  inconsistent_naval_policy: Schema.optionalKey(FieldListSchema),
  attention_to_detail: Schema.optionalKey(FieldListSchema),
  technology_leader: Schema.optionalKey(FieldListSchema),
  hidden_faults: Schema.optionalKey(FieldListSchema),
  kamikaze: Schema.optionalKey(FieldListSchema),
});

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
