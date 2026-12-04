import {
  countEnemySubmarines,
  countTradeProtectionShips,
  isSubmarinePolicyAvailable,
  submarinePolicyOf,
  tradeDutyDesigns,
  tradeProtectionQuota,
  tradeProtectionShortfall,
  type CampaignSnapshot,
  type NationState,
  type Ship,
  type SubmarinePolicy,
  type TradeProtectionRules,
} from "@bluewave/campaign";
import { compareCodePoints } from "@bluewave/deterministic";
import { ExplanationBuilder, type ExplanationTree } from "@bluewave/events";

export const AI_SUBMARINE_POSTURE_FORMULA = "ai_submarine_posture";
export const AI_SUBMARINE_POSTURE_VERSION = "ai_submarine_posture_v1";
export const AI_TRADE_PARTNER_TENSION_LIMIT = 6;
export const AI_NEUTRAL_TENSION_LIMIT = 8;

export type SubmarinePostureReason =
  | "NO_SUBMARINE_RULES"
  | "NO_SUBMARINES"
  | "NOT_AT_WAR"
  | "PARTNER_TENSION_TOO_HIGH"
  | "ENEMY_COMMERCE_EXPOSED"
  | "ENEMY_CAPITAL_SHIPS_AFLOAT"
  | "DEFAULT_PRIZE_RULES"
  | "POLICY_NOT_AUTHORED";

export interface SubmarinePostureDecision {
  readonly policy: SubmarinePolicy;
  readonly current: SubmarinePolicy;
  readonly change: boolean;
  readonly reason: SubmarinePostureReason;
  readonly tree: ExplanationTree;
}

type PostureSnapshot = Pick<CampaignSnapshot, "nations" | "designs" | "politics">;

const CODE_SOURCE = { kind: "code", ref: "packages/ai/src/submarinePostureBehaviour.ts" } as const;

function shipsOf(nation: NationState): readonly Ship[] {
  return nation.fleets.flatMap((fleet) => fleet.ships);
}

function leaf(name: string, result: number): ExplanationBuilder {
  return new ExplanationBuilder(
    `${AI_SUBMARINE_POSTURE_FORMULA}.${name}`,
    AI_SUBMARINE_POSTURE_VERSION,
  )
    .withResult(result)
    .withOperation("identity")
    .withSource(CODE_SOURCE);
}

interface Evidence {
  readonly engaged: boolean;
  readonly submarines: number;
  readonly enemyShortfallBp: number;
  readonly enemyCapitalShips: number;
  readonly tensePartners: number;
  readonly worstTension: number;
}

function partnerRisk(
  snapshot: PostureSnapshot,
  nationId: string,
): { readonly tensePartners: number; readonly worstTension: number } {
  let tensePartners = 0;
  let worstTension = 0;
  for (const relation of snapshot.politics.relations) {
    if (relation.nationA !== nationId && relation.nationB !== nationId) continue;
    const limit =
      relation.relation === "trade_agreement"
        ? AI_TRADE_PARTNER_TENSION_LIMIT
        : relation.relation === "neutral"
          ? AI_NEUTRAL_TENSION_LIMIT
          : undefined;
    if (limit === undefined) continue;
    worstTension = Math.max(worstTension, relation.tension);
    if (relation.tension >= limit) tensePartners += 1;
  }
  return { tensePartners, worstTension };
}

function gather(
  snapshot: PostureSnapshot,
  nation: NationState,
  enemy: NationState,
  rules: TradeProtectionRules,
  engaged: boolean,
): Evidence {
  const threat = rules.submarineThreat;
  const designs = tradeDutyDesigns(snapshot.designs);
  const submarines =
    threat === undefined ? 0 : countEnemySubmarines(threat, shipsOf(nation), designs);
  const enemyShips = shipsOf(enemy);
  const quota = tradeProtectionQuota(
    rules,
    enemyShips.filter((ship) => !ship.isUnderConstruction).length,
    Number(enemy.baseResources ?? 0),
    submarines,
  );
  const duty = countTradeProtectionShips(rules, enemyShips, designs);
  const heavy = threat?.warshipAttack?.heavyHullTypes ?? [];
  const enemyCapitalShips = enemyShips.filter((ship) => {
    const hull = designs.get(ship.designVersionId)?.hullType;
    return (
      !ship.isUnderConstruction &&
      ship.readiness === "ACTIVE" &&
      hull !== undefined &&
      heavy.includes(hull)
    );
  }).length;
  return {
    engaged,
    submarines,
    enemyShortfallBp: tradeProtectionShortfall(quota, duty).shortfallBp,
    enemyCapitalShips,
    ...partnerRisk(snapshot, nation.id),
  };
}

function verdict(
  evidence: Evidence,
  hasRules: boolean,
  current: SubmarinePolicy,
): { readonly policy: SubmarinePolicy; readonly reason: SubmarinePostureReason } {
  if (!hasRules) return { policy: current, reason: "NO_SUBMARINE_RULES" };
  if (evidence.submarines === 0) return { policy: current, reason: "NO_SUBMARINES" };
  if (!evidence.engaged) return { policy: "PRIZE_RULES", reason: "NOT_AT_WAR" };
  if (evidence.enemyShortfallBp > 0) {
    return evidence.tensePartners > 0
      ? { policy: "PRIZE_RULES", reason: "PARTNER_TENSION_TOO_HIGH" }
      : { policy: "UNRESTRICTED", reason: "ENEMY_COMMERCE_EXPOSED" };
  }
  if (evidence.enemyCapitalShips > 0) {
    return { policy: "FLEET_SUPPORT", reason: "ENEMY_CAPITAL_SHIPS_AFLOAT" };
  }
  return { policy: "PRIZE_RULES", reason: "DEFAULT_PRIZE_RULES" };
}

export function decideSubmarinePolicy(
  snapshot: PostureSnapshot,
  nationId: string,
  enemyId: string,
  rules: TradeProtectionRules,
  context: { readonly engaged: boolean },
): SubmarinePostureDecision {
  const nation = snapshot.nations.get(nationId);
  const enemy = snapshot.nations.get(enemyId);
  const current = nation === undefined ? "PRIZE_RULES" : submarinePolicyOf(nation);
  const evidence =
    nation === undefined || enemy === undefined
      ? {
          engaged: false,
          submarines: 0,
          enemyShortfallBp: 0,
          enemyCapitalShips: 0,
          tensePartners: 0,
          worstTension: 0,
        }
      : gather(snapshot, nation, enemy, rules, context.engaged);
  const chosen = verdict(evidence, rules.submarineThreat !== undefined, current);
  const { policy, reason } =
    chosen.policy === current || isSubmarinePolicyAvailable(rules.submarineThreat, chosen.policy)
      ? chosen
      : { policy: current, reason: "POLICY_NOT_AUTHORED" as const };
  const tree = new ExplanationBuilder(AI_SUBMARINE_POSTURE_FORMULA, AI_SUBMARINE_POSTURE_VERSION)
    .withInput("nationId", nationId)
    .withInput("enemyId", enemyId)
    .withInput("current", current)
    .withInput("policy", policy)
    .withInput("reason", reason)
    .withResult(policy === current ? 0 : 1)
    .withOperation("identity")
    .withSource(CODE_SOURCE)
    .addChild(leaf("war_state", evidence.engaged ? 1 : 0).build())
    .addChild(leaf("submarines", evidence.submarines).build())
    .addChild(
      leaf("enemy_exposure", evidence.enemyShortfallBp)
        .withUnit("bp")
        .withIntermediate("enemyCapitalShips", evidence.enemyCapitalShips)
        .build(),
    )
    .addChild(
      leaf("partner_risk", evidence.tensePartners)
        .withIntermediate("worstTension", evidence.worstTension)
        .withInput("tradePartnerLimit", AI_TRADE_PARTNER_TENSION_LIMIT)
        .withInput("neutralLimit", AI_NEUTRAL_TENSION_LIMIT)
        .build(),
    )
    .build();
  return { policy, current, change: policy !== current, reason, tree };
}

const POSTURE_RANK: Readonly<Record<SubmarinePolicy, number>> = {
  PRIZE_RULES: 0,
  FLEET_SUPPORT: 1,
  UNRESTRICTED: 2,
};

export function liveWarEnemiesOf(
  snapshot: Pick<CampaignSnapshot, "wars">,
  nationId: string,
): readonly string[] {
  const enemies = new Set<string>();
  for (const war of snapshot.wars.wars) {
    if (war.status !== "ACTIVE" && war.status !== "DECLARED_NOT_ACTIVE") continue;
    if (war.attackerId === nationId) enemies.add(war.defenderId);
    else if (war.defenderId === nationId) enemies.add(war.attackerId);
  }
  return [...enemies].sort(compareCodePoints);
}

export function decideSubmarinePostureAgainst(
  snapshot: PostureSnapshot,
  nationId: string,
  enemyIds: readonly string[],
  fallbackEnemyId: string,
  rules: TradeProtectionRules,
): SubmarinePostureDecision {
  if (enemyIds.length === 0) {
    return decideSubmarinePolicy(snapshot, nationId, fallbackEnemyId, rules, { engaged: false });
  }
  let best: SubmarinePostureDecision | undefined;
  for (const enemyId of [...enemyIds].sort(compareCodePoints)) {
    const decision = decideSubmarinePolicy(snapshot, nationId, enemyId, rules, { engaged: true });
    if (best === undefined || POSTURE_RANK[decision.policy] > POSTURE_RANK[best.policy]) {
      best = decision;
    }
  }
  return best!;
}
