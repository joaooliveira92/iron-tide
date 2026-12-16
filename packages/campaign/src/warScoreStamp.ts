import { Schema } from "effect";

export const WarScoreStampSchema = Schema.Struct({
  warId: Schema.NonEmptyString,
  attackerWarScore: Schema.Finite,
  defenderWarScore: Schema.Finite,
  sinceMonth: Schema.String.check(Schema.isPattern(/^\d{4}-(0[1-9]|1[0-2])$/)),
});

export type WarScoreStamp = typeof WarScoreStampSchema.Type;
