import {
  battleReadiness,
  invasionRange,
  isShipOperational,
  isWithinInvasionRange,
  priorWarsBetween,
  seaDistancesKm,
  SURPRISE_ATTACK_STREAM,
  SURPRISE_ATTACK_TRAIT,
  surpriseAttackChanceBp,
  surpriseAttackEra,
  type CampaignSnapshot,
  type InvasionResult,
  type Ship,
  type WarDeclaration,
} from "@bluewave/campaign";
import { BATTLE_READINESS_FLOOR, type ScriptedEngagement } from "@bluewave/combat/generation";
import type { SurpriseAttackRules } from "@bluewave/content-schema";
import { canFightInTheater, recordInvasionResult } from "./invasionLaunch.js";
import type { PhaseContext } from "./pipeline.js";
import { createRaiderDraw } from "./raiderDisposition.js";

export const SURPRISE_ATTACK_REASON = "SURPRISE_ATTACK";

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function laidUpButUsable(ship: Ship): boolean {
  return (
    isShipOperational(ship) &&
    (ship.readiness === "RESERVE" || ship.readiness === "MOTHBALLED") &&
    ship.inBattleId === undefined &&
    battleReadiness(ship.crewQuality) >= BATTLE_READINESS_FLOOR
  );
}

function anchoredDefenders(snapshot: CampaignSnapshot, defenderId: string): Map<string, Ship[]> {
  const byArea = new Map<string, Ship[]>();
  for (const fleet of snapshot.nations.get(defenderId)?.fleets ?? []) {
    for (const ship of fleet.ships) {
      if (!canFightInTheater(ship) && !laidUpButUsable(ship)) continue;
      const list = byArea.get(ship.locationAreaId) ?? [];
      list.push(ship);
      byArea.set(ship.locationAreaId, list);
    }
  }
  return byArea;
}

function pickAnchorage(
  byArea: Map<string, Ship[]>,
  distanceFromPorts: ReadonlyMap<string, number>,
  inReach: (km: number) => boolean,
): string | undefined {
  const scored = [...byArea.entries()]
    .filter(([areaId]) => {
      const km = distanceFromPorts.get(areaId);
      return km !== undefined && inReach(km);
    })
    .map(([areaId, ships]) => ({
      areaId,
      strength: ships.reduce((sum, s) => sum + Number(s.firepower), 0),
    }))
    .sort((a, b) => b.strength - a.strength || compare(a.areaId, b.areaId));
  return scored[0]?.areaId;
}

function strikeForce(
  snapshot: CampaignSnapshot,
  rules: SurpriseAttackRules,
  attackerId: string,
  anchorage: string,
  inReach: (km: number) => boolean,
): { strike: Ship[]; heavy: Ship[] } {
  const distances = seaDistancesKm(snapshot.world, [anchorage]);
  const strike: Ship[] = [];
  const heavy: Ship[] = [];
  for (const fleet of snapshot.nations.get(attackerId)?.fleets ?? []) {
    for (const ship of fleet.ships) {
      if (!canFightInTheater(ship)) continue;
      const km = distances.get(ship.locationAreaId);
      if (km === undefined || !inReach(km)) continue;
      const hull = snapshot.designs.get(ship.designVersionId)?.hullType;
      if (hull !== undefined && rules.strikeHullTypes.includes(hull)) strike.push(ship);
      else heavy.push(ship);
    }
  }
  const byId = (a: Ship, b: Ship): number => compare(a.id, b.id);
  return { strike: strike.sort(byId), heavy: heavy.sort(byId) };
}

function surpriseOne(
  ctx: PhaseContext,
  rules: SurpriseAttackRules,
  war: WarDeclaration,
  draw: ReturnType<typeof createRaiderDraw>,
): ScriptedEngagement | undefined {
  const snapshot = ctx.snapshot.current;
  const month = ctx.campaignMonth;
  const attackerId = war.attackerId;
  const defenderId = war.defenderId;
  const base: Omit<InvasionResult, "outcome"> = {
    warId: war.id,
    invaderId: attackerId,
    defenderId,
    areaId: snapshot.nations.get(defenderId)?.homeAreaId ?? "-",
    month,
    marginBp: 0,
    probabilityBp: 0,
  };
  if (!surpriseAttackEra(rules, month)) {
    recordInvasionResult(ctx, { ...base, outcome: "SURPRISE_NONE" });
    return undefined;
  }
  const probabilityBp = surpriseAttackChanceBp(
    rules,
    priorWarsBetween(snapshot.wars.wars, war.id, attackerId, defenderId),
  );
  const drawBp = draw(
    SURPRISE_ATTACK_STREAM,
    `${war.id}/${month}`,
    probabilityBp,
    SURPRISE_ATTACK_REASON,
    (value) => (value < probabilityBp ? "STRIKE" : "HOLD"),
    { attackerId, defenderId },
  );
  if (drawBp >= probabilityBp) {
    recordInvasionResult(ctx, { ...base, probabilityBp, drawBp, outcome: "SURPRISE_NONE" });
    return undefined;
  }
  const invasionRules = ctx.engineOptions?.invasion;
  if (invasionRules === undefined) return undefined;
  const range = invasionRange(snapshot, invasionRules, attackerId, month);
  const inReach = (km: number): boolean => isWithinInvasionRange(range, km);
  const byArea = anchoredDefenders(snapshot, defenderId);
  const attackerPorts = (snapshot.world.ports ?? [])
    .filter((p) => p.nationId === attackerId)
    .map((p) => p.areaId);
  const fromPorts = seaDistancesKm(snapshot.world, attackerPorts);
  const anchorage = pickAnchorage(byArea, fromPorts, inReach);
  const force =
    anchorage === undefined
      ? undefined
      : strikeForce(snapshot, rules, attackerId, anchorage, inReach);
  if (anchorage === undefined || force === undefined || force.strike.length === 0) {
    recordInvasionResult(ctx, {
      ...base,
      probabilityBp,
      drawBp,
      areaId: anchorage ?? base.areaId,
      outcome: "SURPRISE_NONE",
    });
    return undefined;
  }
  recordInvasionResult(ctx, {
    ...base,
    probabilityBp,
    drawBp,
    areaId: anchorage,
    outcome: "SURPRISE_STRUCK",
  });
  return {
    missionType: "FLEET_BATTLE",
    engagementKind: "SURPRISE_ATTACK",
    warId: war.id,
    areaId: anchorage,
    attackerNationId: attackerId,
    defenderNationId: defenderId,
    attackerShipIds: [...force.strike, ...force.heavy].map((s) => s.id),
    defenderShipIds: (byArea.get(anchorage) ?? []).map((s) => s.id).sort(compare),
    surprisedCrewBp: rules.surprisedCrewBp,
  };
}

export function runSurpriseAttacks(ctx: PhaseContext): ScriptedEngagement[] {
  const rules = ctx.engineOptions?.invasion?.surprise;
  if (rules === undefined) return [];
  const snapshot = ctx.snapshot.current;
  const starting = snapshot.wars.wars.filter(
    (war) =>
      war.status === "DECLARED_NOT_ACTIVE" &&
      war.startDate === ctx.campaignMonth &&
      ((snapshot.nations.get(war.attackerId)?.traits ?? []) as readonly string[]).includes(
        SURPRISE_ATTACK_TRAIT,
      ),
  );
  if (starting.length === 0) return [];
  const draw = createRaiderDraw(ctx, "battle_generation");
  const strikes: ScriptedEngagement[] = [];
  for (const war of starting) {
    const strike = surpriseOne(ctx, rules, war, draw);
    if (strike !== undefined) strikes.push(strike);
  }
  return strikes;
}
