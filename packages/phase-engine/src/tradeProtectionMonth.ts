import {
  applyMerchantLoss,
  applyUnrestDelta,
  countTradeProtectionShips,
  isRaiderBlockedByBlockade,
  isRaiderEligible,
  merchantLossChanceBp,
  MERCHANT_POOL_FULL_BP,
  recoverMerchantPool,
  shortfallPrestigeLossBp,
  submarineThreatForVictim,
  tradeProtectionQuota,
  tradeProtectionShortfall,
  tradeProtectionUnrestStep,
  unlockedTechnologyIds,
  unrestOf,
  type NationState,
  type TradeDutyDesign,
  type TradeProtectionRules,
  type TradeProtectionState,
  type WarDeclaration,
} from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import { canonicalSerialize, sha256Hex } from "@bluewave/deterministic";
import type { DomainEventEnvelope } from "@bluewave/events";
import { Result } from "effect";
import type { PhaseContext } from "./pipeline.js";
import { applyPrestigeChange } from "./prestigeApplication.js";
import {
  drawSubmarineAttacks,
  fleetSupportSubmarines,
  opposingSubmarines,
  type SubmarineAttackResult,
  type SunkSubmarine,
} from "./tradeSubmarines.js";
import { applyRaiderInterceptionForMonth } from "./raiderInterceptionMonth.js";
import {
  activeWars,
  byId,
  designMap,
  shipsOf,
  tradeAttackersOf,
  withoutShips,
} from "./tradeWarContext.js";
import { applyUnrestContributions } from "./unrestApplication.js";

const TRADE_EVENT_VERSION = "0.1.0" as const;
const TRADE_STREAM_FAMILY = "trade/loss";
const TRADE_DRAW_RANGE_BP = 10_000;
const NO_SUBMARINE_ATTACK: SubmarineAttackResult = {
  hits: 0,
  unrestrictedHits: 0,
  sunkQShips: [],
  sunkSubmarines: [],
};

export const TRADE_MONTH_INVALID = "TRADE_PROTECTION_MONTH_INVALID";
export const TRADE_RAIDER_HIT_REASON = "RAIDER_HIT";
export const TRADE_SHORTFALL_PRESSURE_REASON = "SHORTFALL_PRESSURE";

export function tradeProtectionAssessedEvent(
  nationId: string,
  state: TradeProtectionState,
  seq: SafeInt,
  campaignMonth: string,
): DomainEventEnvelope {
  return {
    eventId: `TradeProtectionAssessed-${nationId}-${String(seq)}`,
    version: TRADE_EVENT_VERSION,
    aggregateType: "nation",
    aggregateId: nationId,
    eventType: "TradeProtectionAssessed",
    timestamp: `${campaignMonth}-01T00:00:00.000Z`,
    body: {
      kind: "TradeProtectionAssessed",
      nationId,
      month: campaignMonth,
      quota: SafeInt(state.quota),
      assigned: SafeInt(state.assigned),
      shortfall: SafeInt(state.shortfall),
      shortfallBp: SafeInt(state.shortfallBp),
    },
    sequenceNumber: seq,
  };
}

export function merchantLossSufferedEvent(
  nationId: string,
  loss: {
    readonly raiderHits: number;
    readonly submarineHits: number;
    readonly pressureHit: boolean;
    readonly lossBp: number;
    readonly poolBefore: number;
    readonly poolAfter: number;
  },
  seq: SafeInt,
  campaignMonth: string,
): DomainEventEnvelope {
  return {
    eventId: `MerchantLossSuffered-${nationId}-${String(seq)}`,
    version: TRADE_EVENT_VERSION,
    aggregateType: "nation",
    aggregateId: nationId,
    eventType: "MerchantLossSuffered",
    timestamp: `${campaignMonth}-01T00:00:00.000Z`,
    body: {
      kind: "MerchantLossSuffered",
      nationId,
      month: campaignMonth,
      raiderHits: SafeInt(loss.raiderHits),
      submarineHits: SafeInt(loss.submarineHits),
      pressureHit: loss.pressureHit,
      lossBp: SafeInt(loss.lossBp),
      poolBefore: SafeInt(loss.poolBefore),
      poolAfter: SafeInt(loss.poolAfter),
    },
    sequenceNumber: seq,
  };
}

function assess(
  rules: TradeProtectionRules,
  nation: NationState,
  designs: ReadonlyMap<string, TradeDutyDesign>,
  previous: TradeProtectionState | undefined,
  assessed: boolean,
  campaignMonth: string,
  enemySubmarines: number,
  fleetSupportBoats: number,
): TradeProtectionState {
  const ships = shipsOf(nation);
  const pool = previous?.merchantPoolBp ?? MERCHANT_POOL_FULL_BP;
  if (!assessed) {
    return {
      month: campaignMonth,
      quota: 0,
      assigned: 0,
      shortfall: 0,
      shortfallBp: 0,
      merchantPoolBp: pool,
    };
  }
  const operational = ships.filter((ship) => !ship.isUnderConstruction).length;
  const quota = tradeProtectionQuota(
    rules,
    operational,
    Number(nation.baseResources ?? 0),
    enemySubmarines,
    fleetSupportBoats,
  );
  const assigned = countTradeProtectionShips(rules, ships, designs);
  return {
    month: campaignMonth,
    quota,
    assigned,
    ...tradeProtectionShortfall(quota, assigned),
    merchantPoolBp: pool,
  };
}

export function applyTradeProtectionForMonth(ctx: PhaseContext): void {
  const rules = ctx.engineOptions?.tradeProtection;
  const playerNationId = ctx.engineOptions?.playerNationId;
  if (rules === undefined) return;
  applyRaiderInterceptionForMonth(ctx, rules, playerNationId);
  const wars = activeWars(ctx);
  const nations = ctx.snapshot.read("nations");
  const designs = designMap(ctx);
  const blockades = ctx.snapshot.read("wars").blockadeState;
  const engine = ctx.rng.engine();
  const rulesetVersion = ctx.snapshot.read("rulesetVersion");
  const month = ctx.campaignMonth;

  const warsOfVictim = new Map<string, WarDeclaration[]>();
  for (const war of wars) {
    for (const nationId of [...war.attackerSideMembers, ...war.defenderSideMembers]) {
      const list = warsOfVictim.get(nationId);
      if (list === undefined) warsOfVictim.set(nationId, [war]);
      else list.push(war);
    }
  }
  const victims = new Set<string>(warsOfVictim.keys());
  for (const [nationId, nation] of nations) {
    if (nation.tradeProtection !== undefined) victims.add(nationId);
  }

  const updated = new Map(nations);
  const unrestRises: Array<readonly [string, number]> = [];
  const prestigeLosses: Array<readonly [string, number]> = [];
  const sunkSubmarines: SunkSubmarine[] = [];
  for (const victimId of [...victims].sort(byId)) {
    const nation = nations.get(victimId);
    if (nation === undefined) continue;
    const atWar = warsOfVictim.get(victimId) ?? [];
    const isPlayer = victimId === playerNationId && atWar.length > 0;
    const assessed = atWar.length > 0;
    const attackers = tradeAttackersOf(nations, atWar, victimId);
    const threat = rules.submarineThreat;
    const enemySubmarines =
      assessed && threat !== undefined ? opposingSubmarines(threat, attackers, designs) : 0;
    const fleetSupportBoats =
      assessed && threat !== undefined ? fleetSupportSubmarines(threat, attackers, designs) : 0;
    const state = assess(
      rules,
      nation,
      designs,
      nation.tradeProtection,
      assessed,
      month,
      enemySubmarines,
      fleetSupportBoats,
    );

    let hits = 0;
    for (const { warId, nationId: opponentId, ships } of attackers) {
      if (isRaiderBlockedByBlockade(blockades, opponentId, victimId)) continue;
      for (const ship of ships) {
        const design = designs.get(ship.designVersionId);
        if (design === undefined || !isRaiderEligible(rules, ship, design)) continue;
        const chanceBp = merchantLossChanceBp(rules, state.shortfallBp);
        const entityKey = `${warId}/${ship.id}/${victimId}/${month}`;
        const draw = Math.floor(
          engine.stream(`${TRADE_STREAM_FAMILY}/${entityKey}`).next() * TRADE_DRAW_RANGE_BP,
        );
        const hit = draw < chanceBp;
        ctx.randomLedger.record({
          streamId: TRADE_STREAM_FAMILY,
          entityKey,
          phase: "resolve_diplomacy",
          rulesetVersion,
          inputHash: sha256Hex(
            canonicalSerialize({ entityKey, chanceBp, hullType: design.hullType }),
          ),
          draw,
          outcome: hit ? "HIT" : "MISS",
          reasonCode: TRADE_RAIDER_HIT_REASON,
        });
        if (hit) hits += 1;
      }
    }

    const attack =
      threat === undefined
        ? NO_SUBMARINE_ATTACK
        : drawSubmarineAttacks({
            ctx,
            engine,
            streamFamily: TRADE_STREAM_FAMILY,
            drawRange: TRADE_DRAW_RANGE_BP,
            rulesetVersion,
            shortfallAmplifyBp: rules.shortfallAmplifyBp,
            threat: submarineThreatForVictim(threat, unlockedTechnologyIds(nation.research)),
            attackers,
            victimId,
            victimShortfallBp: state.shortfallBp,
            victimShips: shipsOf(nation),
            contributingHullTypes: rules.contributingHullTypes,
            amcHullType: rules.amcHullType,
            blockades,
            designs,
            month,
            sunkBoatIds: new Set(sunkSubmarines.map((boat) => boat.shipId)),
          });
    const { hits: submarineHits, sunkQShips } = attack;
    sunkSubmarines.push(...attack.sunkSubmarines);

    let pressureHit = false;
    if (isPlayer && state.shortfallBp > 0 && threat === undefined) {
      const entityKey = `pressure/${victimId}/${month}`;
      const draw = Math.floor(
        engine.stream(`${TRADE_STREAM_FAMILY}/${entityKey}`).next() * TRADE_DRAW_RANGE_BP,
      );
      pressureHit = draw < rules.pressureChanceBp;
      ctx.randomLedger.record({
        streamId: TRADE_STREAM_FAMILY,
        entityKey,
        phase: "resolve_diplomacy",
        rulesetVersion,
        inputHash: sha256Hex(
          canonicalSerialize({ entityKey, chanceBp: rules.pressureChanceBp, state }),
        ),
        draw,
        outcome: pressureHit ? "HIT" : "MISS",
        reasonCode: TRADE_SHORTFALL_PRESSURE_REASON,
      });
    }

    const lossBp =
      hits * rules.lossPerHitBp +
      submarineHits * (threat?.lossPerHitBp ?? 0) +
      (pressureHit ? rules.pressureLossBp : 0);
    const poolBefore = state.merchantPoolBp;
    const poolAfter =
      lossBp > 0 ? applyMerchantLoss(poolBefore, lossBp) : recoverMerchantPool(rules, poolBefore);
    const sinkings = {
      raiderHits: hits,
      submarineHits,
      submarinesSunk: attack.sunkSubmarines.length,
      qShipsSunk: sunkQShips.length,
    };
    const next: TradeProtectionState = {
      ...state,
      merchantPoolBp: poolAfter,
      ...(Object.values(sinkings).some((count) => count > 0) ? { sinkings } : {}),
    };

    if (isPlayer) {
      ctx.eventLedger.append(tradeProtectionAssessedEvent(victimId, next, ctx.nextSeq(), month));
    }
    if (lossBp > 0 && poolAfter !== poolBefore) {
      ctx.eventLedger.append(
        merchantLossSufferedEvent(
          victimId,
          {
            raiderHits: hits,
            submarineHits,
            pressureHit,
            lossBp: SafeInt.sub(SafeInt(poolBefore), SafeInt(poolAfter)),
            poolBefore,
            poolAfter,
          },
          ctx.nextSeq(),
          month,
        ),
      );
    }

    const stepResult = tradeProtectionUnrestStep(rules, poolAfter, month);
    if (Result.isFailure(stepResult))
      ctx.collector.addError(TRADE_MONTH_INVALID, stepResult.failure.message, {
        stage: "resolve_diplomacy",
        entityId: victimId,
      });
    const step = Result.isSuccess(stepResult) ? stepResult.success : 0;
    updated.set(victimId, {
      ...withoutShips(nation, sunkQShips),
      tradeProtection: next,
    });
    const delta = step > 0 ? applyUnrestDelta(nation.unrest, step) - unrestOf(nation) : 0;
    const unrestrictedUnrest = (threat?.unrestricted?.unrestPerHit ?? 0) * attack.unrestrictedHits;
    const totalDelta =
      unrestrictedUnrest > 0
        ? applyUnrestDelta(unrestOf(nation) + delta, unrestrictedUnrest) - unrestOf(nation)
        : delta;
    if (totalDelta !== 0) unrestRises.push([victimId, totalDelta]);
    if (assessed && rules.shortfallPrestige !== undefined) {
      const prestigeLossBp = shortfallPrestigeLossBp(rules.shortfallPrestige, state.shortfallBp);
      if (prestigeLossBp > 0) prestigeLosses.push([victimId, prestigeLossBp]);
    }
  }
  for (const nationId of new Set(sunkSubmarines.map((boat) => boat.nationId))) {
    const owner = updated.get(nationId);
    if (owner === undefined) continue;
    updated.set(
      nationId,
      withoutShips(
        owner,
        sunkSubmarines.filter((boat) => boat.nationId === nationId).map((boat) => boat.shipId),
      ),
    );
  }
  ctx.snapshot.write("nations", updated);
  for (const [victimId, delta] of unrestRises) {
    applyUnrestContributions(ctx, victimId, [{ reasonCode: "TRADE_LOSS", delta }]);
  }
  for (const [victimId, lossBp] of prestigeLosses) {
    applyPrestigeChange(ctx, victimId, "TRADE_SHORTFALL", {
      kind: "PROPORTIONAL_LOSS",
      basisPoints: SafeInt(lossBp),
    });
  }
}
