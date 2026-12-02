import type { InvasionRules } from "@bluewave/content-schema";
import { Result } from "effect";
import { monthIndex } from "./eventDraw.js";
import {
  InvasionNotAtWar,
  InvasionOutOfRange,
  InvasionTargetNotEnemy,
  InvasionTargetProtected,
  type InvasionSelectionError,
} from "./invasionTarget.js";
import { isSeaArea } from "./seaArea.js";
import type {
  AreaData,
  BlockadeState,
  PortData,
  PossessionData,
  RouteData,
  TechnologyDefinitionData,
  WarDeclaration,
} from "./state.js";

export const KM_PER_NAUTICAL_MILE_MILLI = 1852;
export const AMPHIBIOUS_RESEARCH_FIELD = "AMPHIBIOUS_OPERATIONS";
export const GLOBAL_NAVAL_POWER_TRAIT = "global_naval_power";
export const SURPRISE_ATTACK_TRAIT = "surprise_attack";

export type InvasionModifierId = "amphibious" | "globalNavalPower" | "surpriseAttack" | "blockade";

export interface InvasionModifier {
  readonly id: InvasionModifierId;
  readonly bp: number;
}

export interface InvasionRange {
  readonly baseNm: number;
  readonly modifiers: readonly InvasionModifier[];
  readonly multiplierBp: number;
  readonly effectiveNmMilli: number;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export interface InvasionNation {
  readonly traits?: readonly string[] | undefined;
  readonly homeAreaId?: string | undefined;
  readonly research: { readonly discoveredTechs: readonly string[] };
}

export interface InvasionWorld {
  readonly areas: readonly Pick<AreaData, "id" | "type">[];
  readonly routes: readonly Pick<RouteData, "from" | "to" | "type" | "distance">[];
  readonly ports: readonly Pick<PortData, "areaId" | "nationId">[];
  readonly possessions?: readonly Pick<PossessionData, "nationId" | "areaId">[] | undefined;
  readonly technologies?:
    | readonly Pick<TechnologyDefinitionData, "techId" | "researchFieldId">[]
    | undefined;
}

export type InvasionWar = Pick<
  WarDeclaration,
  "id" | "attackerId" | "attackerSideMembers" | "defenderSideMembers" | "startDate" | "status"
>;

export interface InvasionSnapshot {
  readonly nations: ReadonlyMap<string, InvasionNation>;
  readonly world: InvasionWorld;
  readonly wars: {
    readonly wars: readonly InvasionWar[];
    readonly blockadeState: readonly Pick<
      BlockadeState,
      "blockadedNationId" | "establishedMonth"
    >[];
  };
}

function amphibiousTechCount(
  world: Pick<InvasionWorld, "technologies">,
  nation: Pick<InvasionNation, "research">,
): number {
  const fieldOf = new Map(
    (world.technologies ?? []).map((tech) => [tech.techId, tech.researchFieldId]),
  );
  return nation.research.discoveredTechs.filter(
    (techId) => fieldOf.get(techId) === AMPHIBIOUS_RESEARCH_FIELD,
  ).length;
}

function inFirstYearOfWar(
  wars: readonly InvasionWar[],
  nationId: string,
  month: string,
  windowMonths: number,
): boolean {
  const now = monthIndex(month);
  return wars.some((war) => {
    if (war.status === "ENDED") return false;
    if (war.attackerId !== nationId) return false;
    const elapsed = now - monthIndex(war.startDate.slice(0, 7));
    return elapsed >= 0 && elapsed < windowMonths;
  });
}

export function invasionRange(
  snapshot: InvasionSnapshot,
  rules: InvasionRules,
  invaderId: string,
  month: string,
): InvasionRange {
  const nation = snapshot.nations.get(invaderId);
  const baseNm = rules.nationRangeNm?.[invaderId] ?? rules.defaultRangeNm;
  const modifiers: InvasionModifier[] = [];
  const traits: readonly string[] = nation?.traits ?? [];
  const techs = nation === undefined ? 0 : amphibiousTechCount(snapshot.world, nation);
  if (techs > 0)
    modifiers.push({ id: "amphibious", bp: techs * rules.modifiers.amphibiousPerTechBp });
  if (traits.includes(GLOBAL_NAVAL_POWER_TRAIT))
    modifiers.push({ id: "globalNavalPower", bp: rules.modifiers.globalNavalPowerBp });
  if (
    traits.includes(SURPRISE_ATTACK_TRAIT) &&
    inFirstYearOfWar(
      snapshot.wars.wars,
      invaderId,
      month,
      rules.modifiers.surpriseAttackWindowMonths,
    )
  )
    modifiers.push({ id: "surpriseAttack", bp: rules.modifiers.surpriseAttackBp });
  const blockaded = snapshot.wars.blockadeState.some(
    (b) =>
      b.blockadedNationId === invaderId &&
      monthIndex(b.establishedMonth.slice(0, 7)) <= monthIndex(month),
  );
  if (blockaded) modifiers.push({ id: "blockade", bp: -rules.modifiers.blockadeReductionBp });
  const multiplierBp = Math.max(0, 10_000 + modifiers.reduce((sum, m) => sum + m.bp, 0));
  return { baseNm, modifiers, multiplierBp, effectiveNmMilli: baseNm * multiplierBp };
}

export function isWithinInvasionRange(range: InvasionRange, distanceKm: number): boolean {
  return distanceKm * 10_000_000 <= range.effectiveNmMilli * KM_PER_NAUTICAL_MILE_MILLI;
}

export function invasionRangeNm(range: InvasionRange): number {
  return Math.floor(range.effectiveNmMilli / 10_000);
}

export function seaDistancesKm(
  world: Pick<InvasionWorld, "areas" | "routes">,
  sourceAreaIds: readonly string[],
): ReadonlyMap<string, number> {
  const seaIds = new Set(world.areas.filter(isSeaArea).map((a) => a.id));
  const edges = new Map<string, { readonly to: string; readonly km: number }[]>();
  const link = (from: string, to: string, km: number): void => {
    const list = edges.get(from) ?? [];
    list.push({ to, km });
    edges.set(from, list);
  };
  for (const route of world.routes) {
    if (route.type !== "sea") continue;
    if (!seaIds.has(route.from) || !seaIds.has(route.to)) continue;
    link(route.from, route.to, Number(route.distance));
    link(route.to, route.from, Number(route.distance));
  }
  const best = new Map<string, number>();
  const settled = new Set<string>();
  for (const id of sourceAreaIds) if (seaIds.has(id)) best.set(id, 0);
  for (;;) {
    let pick: string | null = null;
    for (const [id, km] of best) {
      if (settled.has(id)) continue;
      if (pick === null) pick = id;
      else {
        const pickKm = best.get(pick)!;
        if (km < pickKm || (km === pickKm && compare(id, pick) < 0)) pick = id;
      }
    }
    if (pick === null) return best;
    settled.add(pick);
    const here = best.get(pick)!;
    for (const edge of edges.get(pick) ?? []) {
      const next = here + edge.km;
      const known = best.get(edge.to);
      if (known === undefined || next < known) best.set(edge.to, next);
    }
  }
}

function sideOf(war: InvasionWar, nationId: string): "attacker" | "defender" | null {
  if (war.attackerSideMembers.includes(nationId)) return "attacker";
  if (war.defenderSideMembers.includes(nationId)) return "defender";
  return null;
}

export function invasionDistanceKm(
  snapshot: Pick<InvasionSnapshot, "world">,
  friendlyNationIds: readonly string[],
  targetAreaId: string,
): number | null {
  const sources = snapshot.world.ports
    .filter((port) => friendlyNationIds.includes(port.nationId))
    .map((port) => port.areaId);
  const distance = seaDistancesKm(snapshot.world, sources).get(targetAreaId);
  return distance === undefined ? null : distance;
}

export interface InvasionCandidate {
  readonly areaId: string;
  readonly distanceKm: number | null;
  readonly withinRange: boolean;
  readonly protectedHome: boolean;
}

export interface InvasionRangeReadout {
  readonly warId: string;
  readonly invaderId: string;
  readonly rangeNm: number;
  readonly modifiers: readonly InvasionModifier[];
  readonly candidates: readonly InvasionCandidate[];
}

function enemyAreaIds(
  snapshot: Pick<InvasionSnapshot, "world">,
  enemyIds: readonly string[],
): string[] {
  const ids = new Set<string>();
  for (const possession of snapshot.world.possessions ?? [])
    if (enemyIds.includes(possession.nationId)) ids.add(possession.areaId);
  return [...ids].sort(compare);
}

function homeAreaIds(snapshot: Pick<InvasionSnapshot, "nations">, nationIds: readonly string[]) {
  return nationIds.flatMap((id) => {
    const home = snapshot.nations.get(id)?.homeAreaId;
    return home === undefined ? [] : [home];
  });
}

export function invasionRangeReadout(
  snapshot: InvasionSnapshot,
  rules: InvasionRules,
  warId: string,
  invaderId: string,
  month: string,
): Result.Result<InvasionRangeReadout, InvasionNotAtWar> {
  const war = snapshot.wars.wars.find((w) => w.id === warId);
  const side = war === undefined ? null : sideOf(war, invaderId);
  if (war === undefined || war.status !== "ACTIVE" || side === null)
    return Result.fail(new InvasionNotAtWar({ warId, invaderId }));
  const friendly = side === "attacker" ? war.attackerSideMembers : war.defenderSideMembers;
  const enemies = side === "attacker" ? war.defenderSideMembers : war.attackerSideMembers;
  const range = invasionRange(snapshot, rules, invaderId, month);
  const homes = homeAreaIds(snapshot, enemies);
  const candidates = enemyAreaIds(snapshot, enemies).map((areaId): InvasionCandidate => {
    const distanceKm = invasionDistanceKm(snapshot, friendly, areaId);
    return {
      areaId,
      distanceKm,
      withinRange: distanceKm !== null && isWithinInvasionRange(range, distanceKm),
      protectedHome: rules.homeAreaProtected && homes.includes(areaId),
    };
  });
  return Result.succeed({
    warId,
    invaderId,
    rangeNm: invasionRangeNm(range),
    modifiers: range.modifiers,
    candidates,
  });
}

export function evaluateInvasionTarget(
  snapshot: InvasionSnapshot,
  rules: InvasionRules,
  warId: string,
  invaderId: string,
  areaId: string,
  month: string,
): Result.Result<InvasionCandidate, InvasionSelectionError> {
  const readout = invasionRangeReadout(snapshot, rules, warId, invaderId, month);
  if (Result.isFailure(readout)) return Result.fail(readout.failure);
  const candidate = readout.success.candidates.find((c) => c.areaId === areaId);
  if (candidate === undefined) return Result.fail(new InvasionTargetNotEnemy({ warId, areaId }));
  if (candidate.protectedHome) return Result.fail(new InvasionTargetProtected({ warId, areaId }));
  if (!candidate.withinRange)
    return Result.fail(
      new InvasionOutOfRange({
        warId,
        areaId,
        distanceKm: candidate.distanceKm,
        rangeNm: readout.success.rangeNm,
      }),
    );
  return Result.succeed(candidate);
}
