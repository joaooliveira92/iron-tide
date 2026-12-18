import type {
  InvasionLaunchRules,
  InvasionRules,
  SurpriseAttackRules,
} from "@bluewave/content-schema";
import { Schema } from "effect";
import {
  AMPHIBIOUS_RESEARCH_FIELD,
  invasionRange,
  isWithinInvasionRange,
  seaDistancesKm,
  type InvasionSnapshot,
} from "./invasionRange.js";
import type { CompiledDesignVersion, NationState, Ship, WarDeclaration } from "./state.js";

export const INVASION_LAUNCH_STREAM = "invasion-launch" as const;
export const SURPRISE_ATTACK_STREAM = "surprise-attack" as const;
export const INVASION_DRAW_RANGE_BP = 10_000 as const;
export const INVASION_RESULT_HISTORY = 24 as const;

export const InvasionOutcomeSchema = Schema.Literals([
  "NO_SUPERIORITY",
  "NOT_LAUNCHED",
  "LAUNCHED",
  "LANDED",
  "REPULSED",
  "UNOPPOSED",
  "SURPRISE_STRUCK",
  "SURPRISE_NONE",
]);

export type InvasionOutcome = typeof InvasionOutcomeSchema.Type;

export const InvasionResultSchema = Schema.Struct({
  warId: Schema.NonEmptyString,
  invaderId: Schema.NonEmptyString,
  defenderId: Schema.NonEmptyString,
  areaId: Schema.NonEmptyString,
  month: Schema.String,
  outcome: InvasionOutcomeSchema,
  marginBp: Schema.Finite,
  probabilityBp: Schema.Finite,
  drawBp: Schema.optional(Schema.Finite),
  battleId: Schema.optional(Schema.NonEmptyString),
  victoryLevel: Schema.optional(Schema.Literals(["minor", "major", "decisive"])),
  transferredPossessionIds: Schema.optional(Schema.Array(Schema.String)),
});

export type InvasionResult = typeof InvasionResultSchema.Type;

export function invasionResultsOf(wars: {
  readonly invasionResults?: readonly InvasionResult[] | undefined;
}): readonly InvasionResult[] {
  return wars.invasionResults ?? [];
}

export function withInvasionResult(
  results: readonly InvasionResult[],
  result: InvasionResult,
): InvasionResult[] {
  const same = (r: InvasionResult): boolean =>
    r.warId === result.warId && r.invaderId === result.invaderId && r.month === result.month;
  return [...results.filter((r) => !same(r)), result]
    .sort(
      (a, b) =>
        (a.month < b.month ? -1 : a.month > b.month ? 1 : 0) ||
        (a.warId < b.warId ? -1 : a.warId > b.warId ? 1 : 0) ||
        (a.invaderId < b.invaderId ? -1 : a.invaderId > b.invaderId ? 1 : 0),
    )
    .slice(-INVASION_RESULT_HISTORY);
}

export type VictoryLevel = "minor" | "major" | "decisive";

export interface InvasionTheater {
  readonly invaderShipIds: readonly string[];
  readonly defenderShipIds: readonly string[];
  readonly invaderStrength: number;
  readonly defenderStrength: number;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function shipWeightBp(
  rules: InvasionLaunchRules,
  designs: ReadonlyMap<string, Pick<CompiledDesignVersion, "hullType">>,
  ship: Pick<Ship, "designVersionId">,
): number {
  const hull = designs.get(ship.designVersionId)?.hullType;
  return (hull === undefined ? undefined : rules.hullWeightBp[hull]) ?? rules.defaultHullWeightBp;
}

export function weightedNavalStrength(
  rules: InvasionLaunchRules,
  designs: ReadonlyMap<string, Pick<CompiledDesignVersion, "hullType">>,
  ships: readonly Pick<Ship, "designVersionId" | "firepower">[],
): number {
  return ships.reduce(
    (sum, ship) => sum + Number(ship.firepower) * shipWeightBp(rules, designs, ship),
    0,
  );
}

export function invasionMarginBp(invaderStrength: number, defenderStrength: number): number {
  const total = invaderStrength + defenderStrength;
  if (total <= 0 || invaderStrength <= defenderStrength) return 0;
  return Math.floor(((invaderStrength - defenderStrength) * 10_000) / total);
}

export function amphibiousTechsOf(
  technologies: InvasionSnapshot["world"]["technologies"],
  nation: Pick<NationState, "research">,
): number {
  const fieldOf = new Map((technologies ?? []).map((t) => [t.techId, t.researchFieldId]));
  return nation.research.discoveredTechs.filter(
    (id) => fieldOf.get(id) === AMPHIBIOUS_RESEARCH_FIELD,
  ).length;
}

export function invasionLaunchProbabilityBp(
  rules: InvasionLaunchRules,
  marginBp: number,
  amphibiousTechs: number,
): number {
  if (marginBp <= 0) return 0;
  const slope = Math.floor((marginBp * rules.marginSlopeBp) / 10_000);
  return Math.min(
    rules.maxBp,
    rules.baseBp + slope + Math.max(0, amphibiousTechs) * rules.amphibiousPerTechBp,
  );
}

export interface InvasionTheaterInput {
  readonly snapshot: Pick<InvasionSnapshot, "world" | "wars"> & {
    readonly nations: ReadonlyMap<string, NationState>;
    readonly designs: ReadonlyMap<string, Pick<CompiledDesignVersion, "hullType">>;
  };
  readonly rules: InvasionRules & { readonly launch: InvasionLaunchRules };
  readonly invaderId: string;
  readonly defenderId: string;
  readonly areaId: string;
  readonly month: string;
  readonly canFight: (ship: Ship) => boolean;
}

export function invasionTheater(input: InvasionTheaterInput): InvasionTheater {
  const { snapshot, rules, invaderId, defenderId, areaId, month } = input;
  const range = invasionRange(snapshot, rules, invaderId, month);
  const fromTarget = seaDistancesKm(snapshot.world, [areaId]);
  const inTheater = (ship: Ship): boolean => {
    const km = fromTarget.get(ship.locationAreaId);
    return km !== undefined && isWithinInvasionRange(range, km) && input.canFight(ship);
  };
  const collect = (nationId: string): Ship[] =>
    (snapshot.nations.get(nationId)?.fleets ?? [])
      .flatMap((fleet) => fleet.ships)
      .filter(inTheater)
      .sort((a, b) => compare(a.id, b.id));
  const invader = collect(invaderId);
  const defender = collect(defenderId);
  return {
    invaderShipIds: invader.map((s) => s.id),
    defenderShipIds: defender.map((s) => s.id),
    invaderStrength: weightedNavalStrength(rules.launch, snapshot.designs, invader),
    defenderStrength: weightedNavalStrength(rules.launch, snapshot.designs, defender),
  };
}

export function victoryLevelOf(
  lossFraction: number,
  majorMinFraction: number,
  decisiveMinFraction: number,
): VictoryLevel {
  return lossFraction >= decisiveMinFraction
    ? "decisive"
    : lossFraction >= majorMinFraction
      ? "major"
      : "minor";
}

export function isInvasionSuccess(attackerWon: boolean, level: VictoryLevel): boolean {
  return attackerWon && level !== "minor";
}

export function surpriseAttackEra(rules: SurpriseAttackRules, month: string): boolean {
  return Number(month.slice(0, 4)) < rules.eraEndYear;
}

export function priorWarsBetween(
  wars: readonly Pick<WarDeclaration, "id" | "attackerId" | "defenderId" | "status">[],
  currentWarId: string,
  a: string,
  b: string,
): number {
  return wars.filter(
    (w) =>
      w.id !== currentWarId &&
      w.status === "ENDED" &&
      ((w.attackerId === a && w.defenderId === b) || (w.attackerId === b && w.defenderId === a)),
  ).length;
}

export function surpriseAttackChanceBp(rules: SurpriseAttackRules, priorWars: number): number {
  return Math.max(0, rules.baseChanceBp - Math.max(0, priorWars) * rules.repeatWarDiscountBp);
}
