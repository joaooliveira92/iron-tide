import { Data } from "effect";

export interface ArmsTreatyClass {
  id: string;
  hullTypes: string[];
  maxDisplacementKg: number;
  maxCaliberUm: number;
}

export interface ArmsTreatyCheating {
  displacementBp: number;
  forbiddenGovernments: string[];
  detectionBp: number;
  scandalTension: number;
  scandalPrestige: number;
}

export type ArmsTreatyEndReason = "EXPIRED" | "WAR" | "REPUDIATED";

export interface ActiveTreaty {
  version: 1;
  status: "ACTIVE" | "ENDED";
  signedMonth: string;
  expiresMonth: string;
  signatories: string[];
  classes: ArmsTreatyClass[];
  quotasKg: Record<string, number>;
  cheating: ArmsTreatyCheating;
  salvageBp: number;
  covertDesignIds: string[];
  exposedNationIds: string[];
  endedMonth?: string;
  endReason?: ArmsTreatyEndReason;
}

export class TreatyDisplacementExceeded extends Data.TaggedError("TreatyDisplacementExceeded")<{
  readonly classId: string;
  readonly displacementKg: number;
  readonly limitKg: number;
}> {}

export class TreatyCaliberExceeded extends Data.TaggedError("TreatyCaliberExceeded")<{
  readonly classId: string;
  readonly caliberUm: number;
  readonly limitUm: number;
}> {}

export class TreatyQuotaExceeded extends Data.TaggedError("TreatyQuotaExceeded")<{
  readonly nationId: string;
  readonly usedKg: number;
  readonly addedKg: number;
  readonly quotaKg: number;
}> {}

export type TreatyRejection =
  | TreatyDisplacementExceeded
  | TreatyCaliberExceeded
  | TreatyQuotaExceeded;
