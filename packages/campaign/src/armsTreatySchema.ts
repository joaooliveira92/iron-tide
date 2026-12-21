import { Schema } from "effect";

const int = Schema.Finite.check(Schema.isInt());
const month = Schema.String.check(Schema.isPattern(/^\d{4}-(0[1-9]|1[0-2])$/));

export const ArmsTreatyClassStateSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  hullTypes: Schema.Array(Schema.NonEmptyString),
  maxDisplacementKg: int,
  maxCaliberUm: int,
});

export const ActiveTreatySchema = Schema.Struct({
  version: Schema.Literal(1),
  status: Schema.Literals(["ACTIVE", "ENDED"]),
  signedMonth: month,
  expiresMonth: month,
  signatories: Schema.Array(Schema.NonEmptyString),
  classes: Schema.Array(ArmsTreatyClassStateSchema),
  quotasKg: Schema.Record(Schema.String, int),
  cheating: Schema.Struct({
    displacementBp: int,
    forbiddenGovernments: Schema.Array(Schema.String),
    detectionBp: int,
    scandalTension: int,
    scandalPrestige: int,
  }),
  salvageBp: int,
  covertDesignIds: Schema.Array(Schema.String),
  exposedNationIds: Schema.Array(Schema.String),
  endedMonth: Schema.optional(month),
  endReason: Schema.optional(Schema.Literals(["EXPIRED", "WAR", "REPUDIATED"])),
});
