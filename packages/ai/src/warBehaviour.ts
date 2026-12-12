import { fleetMoveProblem, seaRoute, type CampaignSnapshot } from "@bluewave/campaign";
import {
  NATION_TRAIT_IDS,
  type NationTrait,
  type WarDeclarationRules,
} from "@bluewave/content-schema";
import { ExplanationBuilder, type ExplanationTree } from "@bluewave/events";

import { completedShipsIn, isOutmatched } from "./withdrawalBehaviour.js";

export type WarDeclarationReason =
  | "DECLARE"
  | "UNKNOWN_NATION"
  | "ALREADY_AT_WAR"
  | "ALLIED"
  | "NON_AGGRESSION_PACT"
  | "ALREADY_IN_WAR"
  | "TENSION_BELOW_THRESHOLD"
  | "OUTMATCHED"
  | "UNREACHABLE";

export interface WarDeclarationDecision {
  readonly declare: boolean;
  readonly reason: WarDeclarationReason;
}

export interface WarSortie {
  readonly fleetId: string;
  readonly toAreaId: string;
}

type WarSnapshot = Pick<CampaignSnapshot, "wars" | "world" | "nations" | "politics">;

const BP = 10_000;

function compareCodePoints(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isLiveWar(status: string): boolean {
  return status === "ACTIVE" || status === "DECLARED_NOT_ACTIVE";
}

function liveWarsOf(snapshot: WarSnapshot, nationId: string) {
  return snapshot.wars.wars.filter(
    (w) =>
      isLiveWar(w.status) &&
      (w.attackerSideMembers.includes(nationId) || w.defenderSideMembers.includes(nationId)),
  );
}

function relationBetween(snapshot: WarSnapshot, a: string, b: string) {
  return snapshot.politics.relations.find(
    (r) => (r.nationA === a && r.nationB === b) || (r.nationA === b && r.nationB === a),
  );
}

function navalBudgetOf(snapshot: WarSnapshot, nationId: string): number {
  const nation = snapshot.nations.get(nationId);
  if (nation === undefined) return 0;
  return Math.floor((Number(nation.income) * Number(nation.navalAppropriationRateBp)) / BP);
}

export function fleetAreasOf(snapshot: WarSnapshot, nationId: string): string[] {
  const areas = new Set<string>();
  for (const fleet of snapshot.nations.get(nationId)?.fleets ?? []) {
    for (const ship of fleet.ships) {
      if (!ship.isUnderConstruction) areas.add(ship.locationAreaId);
    }
  }
  return [...areas].sort(compareCodePoints);
}

function reachableEnemyArea(
  snapshot: WarSnapshot,
  nationId: string,
  fleetId: string,
  enemyId: string,
  enemyAreas: readonly string[],
  withdrawalRatioBp: number | undefined,
): { readonly areaId: string; readonly hops: number } | undefined {
  let best: { areaId: string; hops: number } | undefined;
  const fleet = snapshot.nations.get(nationId)?.fleets.find((f) => f.id === fleetId);
  if (fleet === undefined) return undefined;
  const fleetShips = fleet.ships.filter((ship) => !ship.isUnderConstruction).length;
  for (const areaId of enemyAreas) {
    if (
      withdrawalRatioBp !== undefined &&
      isOutmatched(
        completedShipsIn(snapshot, nationId, areaId) + fleetShips,
        completedShipsIn(snapshot, enemyId, areaId),
        withdrawalRatioBp,
      )
    )
      continue;
    if (fleetMoveProblem(snapshot, nationId, fleetId, areaId) !== null) continue;
    const route = seaRoute(snapshot.world, fleet.locationAreaId, areaId);
    if (route === null) continue;
    if (best === undefined || route.length < best.hops) best = { areaId, hops: route.length };
  }
  return best;
}

export function decideWarSorties(
  snapshot: WarSnapshot,
  nationId: string,
  enemyId: string,
  withdrawalRatioBp?: number,
): readonly WarSortie[] {
  const nation = snapshot.nations.get(nationId);
  if (nation === undefined) return [];
  const enemyAreas = fleetAreasOf(snapshot, enemyId);
  const sorties: WarSortie[] = [];
  for (const fleet of [...nation.fleets].sort((a, b) => compareCodePoints(a.id, b.id))) {
    if (fleet.destinationAreaId !== undefined) continue;
    if (enemyAreas.includes(fleet.locationAreaId)) continue;
    const target = reachableEnemyArea(
      snapshot,
      nationId,
      fleet.id,
      enemyId,
      enemyAreas,
      withdrawalRatioBp,
    );
    if (target !== undefined) sorties.push({ fleetId: fleet.id, toAreaId: target.areaId });
  }
  return sorties;
}

type WarDeclarationThresholdRules = Pick<
  WarDeclarationRules,
  "tensionThreshold" | "minimumNavalStrengthRatioBp" | "traitModifiers"
>;

export interface WarDeclarationThresholds {
  readonly tensionThreshold: number;
  readonly minimumNavalStrengthRatioBp: number;
  readonly appliedTraits: readonly NationTrait[];
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function warDeclarationThresholds(
  snapshot: WarSnapshot,
  nationId: string,
  rules: WarDeclarationThresholdRules,
): WarDeclarationThresholds {
  const traits = snapshot.nations.get(nationId)?.traits ?? [];
  let tension = 0;
  let ratio = 0;
  const appliedTraits: NationTrait[] = [];
  for (const trait of NATION_TRAIT_IDS) {
    const modifier = rules.traitModifiers?.[trait];
    if (modifier === undefined || !traits.includes(trait)) continue;
    const t = modifier.tensionThresholdOffset ?? 0;
    const r = modifier.minimumNavalStrengthRatioOffsetBp ?? 0;
    if (t === 0 && r === 0) continue;
    tension += t;
    ratio += r;
    appliedTraits.push(trait);
  }
  return {
    tensionThreshold: clamp(rules.tensionThreshold + tension, 1, 10),
    minimumNavalStrengthRatioBp: clamp(rules.minimumNavalStrengthRatioBp + ratio, 1, 100_000),
    appliedTraits,
  };
}

export const AI_WAR_DECLARATION_FORMULA = "ai.war_declaration_thresholds";

export function explainWarDeclarationThresholds(
  nationId: string,
  rules: WarDeclarationThresholdRules,
  thresholds: WarDeclarationThresholds,
): ExplanationTree {
  return new ExplanationBuilder(AI_WAR_DECLARATION_FORMULA, "1")
    .withInput("nationId", nationId)
    .withInput("baseTensionThreshold", rules.tensionThreshold)
    .withInput("baseMinimumNavalStrengthRatioBp", rules.minimumNavalStrengthRatioBp)
    .withInput("appliedTraits", thresholds.appliedTraits.join(",") || "none")
    .withIntermediate("tensionThreshold", thresholds.tensionThreshold)
    .withIntermediate("minimumNavalStrengthRatioBp", thresholds.minimumNavalStrengthRatioBp)
    .withResult(thresholds.tensionThreshold)
    .withOperation("identity")
    .withSource({ kind: "ruleset", ref: "warDeclaration" })
    .build();
}

export function decideWarDeclaration(
  snapshot: WarSnapshot,
  nationId: string,
  targetId: string,
  baseRules: WarDeclarationThresholdRules,
): WarDeclarationDecision {
  const rules = warDeclarationThresholds(snapshot, nationId, baseRules);
  const no = (reason: WarDeclarationReason): WarDeclarationDecision => ({ declare: false, reason });
  if (nationId === targetId || !snapshot.nations.has(nationId) || !snapshot.nations.has(targetId))
    return no("UNKNOWN_NATION");

  const relation = relationBetween(snapshot, nationId, targetId);
  if (relation?.relation === "at_war") return no("ALREADY_AT_WAR");
  if (relation?.relation === "allied") return no("ALLIED");
  if (relation?.nap === true) return no("NON_AGGRESSION_PACT");

  const ownWars = liveWarsOf(snapshot, nationId);
  if (ownWars.length > 0) {
    const against = ownWars.some(
      (w) => w.attackerSideMembers.includes(targetId) || w.defenderSideMembers.includes(targetId),
    );
    return no(against ? "ALREADY_AT_WAR" : "ALREADY_IN_WAR");
  }

  if ((relation?.tension ?? 0) < rules.tensionThreshold) return no("TENSION_BELOW_THRESHOLD");

  const own = navalBudgetOf(snapshot, nationId);
  const rival = navalBudgetOf(snapshot, targetId);
  if (own * BP < rival * rules.minimumNavalStrengthRatioBp) return no("OUTMATCHED");

  const enemyAreas = fleetAreasOf(snapshot, targetId);
  const nation = snapshot.nations.get(nationId)!;
  const reachable = nation.fleets.some(
    (fleet) =>
      reachableEnemyArea(snapshot, nationId, fleet.id, targetId, enemyAreas, undefined) !==
      undefined,
  );
  return reachable ? { declare: true, reason: "DECLARE" } : no("UNREACHABLE");
}
