import { SafeInt } from "@bluewave/contracts";
import { compareCodePoints } from "@bluewave/deterministic";
import { crewQualityBp } from "./readiness.js";
import type { Ship } from "./state.js";
import type { TradeDutyDesign } from "./tradeProtection.js";

const BP_DENOMINATOR = SafeInt(10_000);

export interface CounterAttackRules {
  readonly perAswLevelBp: number;
  readonly maxBp: number;
}

export interface CounterAttackPatrol {
  readonly shipId: string;
  readonly aswLevel: number;
  readonly crewQualityBp: number;
}

export function counterAttackPatrols(
  ships: readonly Ship[],
  designs: ReadonlyMap<string, TradeDutyDesign>,
): readonly CounterAttackPatrol[] {
  return ships
    .filter(
      (ship) =>
        !ship.isUnderConstruction &&
        ship.readiness === "ACTIVE" &&
        ship.stationAssignment === "TRADE_PROTECTION",
    )
    .map((ship) => ({
      shipId: ship.id,
      aswLevel: designs.get(ship.designVersionId)?.aswLevel ?? 0,
      crewQualityBp: crewQualityBp(ship.crewQuality),
    }))
    .sort((a, b) => compareCodePoints(a.shipId, b.shipId));
}

export function pickCounterAttackPatrol(
  patrols: readonly CounterAttackPatrol[],
  pickDraw: number,
  drawRange: number,
): CounterAttackPatrol | undefined {
  if (patrols.length === 0) return undefined;
  return patrols[Math.min(patrols.length - 1, Math.floor((pickDraw * patrols.length) / drawRange))];
}

export function counterAttackChanceBp(
  rules: CounterAttackRules,
  patrol: Pick<CounterAttackPatrol, "aswLevel" | "crewQualityBp">,
): number {
  if (patrol.aswLevel <= 0) return 0;
  const crewScaled = SafeInt.div(
    SafeInt.mul(SafeInt(patrol.aswLevel * rules.perAswLevelBp), SafeInt(patrol.crewQualityBp)),
    BP_DENOMINATOR,
    "floor",
  );
  return Math.min(rules.maxBp, crewScaled);
}
