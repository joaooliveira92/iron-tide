import { Result, Schema, SchemaIssue } from "effect";

import { CONTENT_DECODE_OPTIONS } from "./decode.js";
import { ProvenanceSchema } from "./provenance.js";

const bp = Schema.Finite.check(Schema.isInt(), Schema.isBetween({ minimum: 0, maximum: 10_000 }));

export const FuelShortageRulesSchema = Schema.Struct({
  sectionVersion: Schema.Literal(1),
  oilAccessNationIds: Schema.Array(Schema.String),
  baseBp: bp,
  perWarMonthBp: bp,
  maxNationBp: bp,
  blockadeMultiplierBp: Schema.Finite.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 10_000, maximum: 100_000 }),
  ),
  referenceDisplacementKg: Schema.Finite.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 1, maximum: 1_000_000_000 }),
  ),
  mixedShareBp: bp,
  provenance: ProvenanceSchema,
});

export type FuelShortageRules = typeof FuelShortageRulesSchema.Type;

export type FuelShortageRulesDecoded =
  | { readonly ok: true; readonly value: FuelShortageRules }
  | { readonly ok: false; readonly field: string; readonly message: string };

const formatter = SchemaIssue.makeFormatterStandardSchemaV1();

export function decodeFuelShortageRules(input: unknown): FuelShortageRulesDecoded {
  const result = Schema.decodeUnknownResult(FuelShortageRulesSchema, {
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
