import {
  counterAttackChanceBp,
  counterAttackPatrols,
  countEnemySubmarines,
  isRaiderBlockedByBlockade,
  pickCounterAttackPatrol,
  qShipIds,
  qShipLossOutcome,
  submarineEscortCounts,
  submarineTradeChanceStages,
  withoutQShips,
  type BlockadeState,
  type Ship,
  type SubmarinePolicy,
  type SubmarineThreatRules,
  type TradeDutyDesign,
} from "@bluewave/campaign";
import { canonicalSerialize, sha256Hex } from "@bluewave/deterministic";
import type { RandomEngine } from "@bluewave/random";
import type { PhaseContext } from "./pipeline.js";

export const TRADE_SUBMARINE_ATTACK_REASON = "SUBMARINE_ATTACK";
export const TRADE_SUBMARINE_QSHIP_LOSS_REASON = "SUBMARINE_QSHIP_LOSS";
export const TRADE_SUBMARINE_COUNTER_PICK_REASON = "SUBMARINE_COUNTER_PICK";
export const TRADE_SUBMARINE_COUNTER_ATTACK_REASON = "SUBMARINE_COUNTER_ATTACK";

export interface TradeAttacker {
  readonly warId: string;
  readonly nationId: string;
  readonly ships: readonly Ship[];
  readonly policy: SubmarinePolicy;
  readonly policySet: boolean;
}

export function opposingSubmarines(
  threat: SubmarineThreatRules,
  attackers: readonly TradeAttacker[],
  designs: ReadonlyMap<string, TradeDutyDesign>,
): number {
  return attackers.reduce(
    (total, attacker) => total + countEnemySubmarines(threat, attacker.ships, designs),
    0,
  );
}

export function fleetSupportSubmarines(
  threat: SubmarineThreatRules,
  attackers: readonly TradeAttacker[],
  designs: ReadonlyMap<string, TradeDutyDesign>,
): number {
  return attackers.reduce(
    (total, attacker) =>
      attacker.policy === "FLEET_SUPPORT"
        ? total + countEnemySubmarines(threat, attacker.ships, designs)
        : total,
    0,
  );
}

export interface SubmarineAttackInput {
  readonly ctx: PhaseContext;
  readonly engine: RandomEngine;
  readonly streamFamily: string;
  readonly drawRange: number;
  readonly rulesetVersion: string;
  readonly shortfallAmplifyBp: number;
  readonly threat: SubmarineThreatRules;
  readonly attackers: readonly TradeAttacker[];
  readonly victimId: string;
  readonly victimShortfallBp: number;
  readonly victimShips: readonly Ship[];
  readonly contributingHullTypes: readonly string[];
  readonly amcHullType: string;
  readonly blockades: readonly Pick<BlockadeState, "blockaderId" | "blockadedNationId">[];
  readonly designs: ReadonlyMap<string, TradeDutyDesign>;
  readonly month: string;
  readonly sunkBoatIds: ReadonlySet<string>;
}

export interface SunkSubmarine {
  readonly nationId: string;
  readonly shipId: string;
}

export interface SubmarineAttackResult {
  readonly hits: number;
  readonly unrestrictedHits: number;
  readonly sunkQShips: readonly string[];
  readonly sunkSubmarines: readonly SunkSubmarine[];
}

export function drawSubmarineAttacks(input: SubmarineAttackInput): SubmarineAttackResult {
  let hits = 0;
  let unrestrictedHits = 0;
  const sunkQShips: string[] = [];
  const sunkSubmarines: SunkSubmarine[] = [];
  const pendingQShips = [
    ...qShipIds({ amcHullType: input.amcHullType }, input.victimShips, input.designs),
  ];
  let qShipsLeft = pendingQShips.length;
  const draw = (key: string): number =>
    Math.floor(input.engine.stream(`${input.streamFamily}/${key}`).next() * input.drawRange);
  const record = (
    entityKey: string,
    value: number,
    outcome: string,
    reasonCode: string,
    inputs: unknown,
  ): void =>
    input.ctx.randomLedger.record({
      streamId: input.streamFamily,
      entityKey,
      phase: "resolve_diplomacy",
      rulesetVersion: input.rulesetVersion,
      inputHash: sha256Hex(canonicalSerialize(inputs)),
      draw: value,
      outcome,
      reasonCode,
    });
  for (const attacker of input.attackers) {
    const threat = attacker.policySet ? input.threat : withoutQShips(input.threat);
    const counts = submarineEscortCounts(
      {
        contributingHullTypes: input.contributingHullTypes,
        amcHullType: input.amcHullType,
        submarineThreat: threat,
      },
      input.victimShips,
      input.designs,
    );
    const blockaded = isRaiderBlockedByBlockade(input.blockades, attacker.nationId, input.victimId);
    for (const ship of attacker.ships) {
      if (input.sunkBoatIds.has(ship.id)) continue;
      if (countEnemySubmarines(threat, [ship], input.designs) === 0) continue;
      const qShips = threat.qShipReductionBp === undefined ? 0 : qShipsLeft;
      const chanceBp = submarineTradeChanceStages(
        { shortfallAmplifyBp: input.shortfallAmplifyBp, submarineThreat: threat },
        input.victimShortfallBp,
        blockaded,
        attacker.policy,
        { ...counts, qShips },
      ).finalBp;
      const entityKey = `sub/${attacker.warId}/${ship.id}/${input.victimId}/${input.month}`;
      const attackDraw = draw(entityKey);
      const hit = attackDraw < chanceBp;
      record(entityKey, attackDraw, hit ? "HIT" : "MISS", TRADE_SUBMARINE_ATTACK_REASON, {
        entityKey,
        chanceBp,
      });
      if (!hit) continue;
      hits += 1;
      if (attacker.policy === "UNRESTRICTED") unrestrictedHits += 1;
      if (qShips > 0 && threat.qShipLoss !== undefined) {
        const lossKey = `qship/${attacker.warId}/${ship.id}/${input.victimId}/${input.month}`;
        const lossDraw = draw(lossKey);
        const outcome = qShipLossOutcome(threat, lossDraw);
        record(lossKey, lossDraw, outcome, TRADE_SUBMARINE_QSHIP_LOSS_REASON, {
          entityKey: lossKey,
          qShips,
          qShipLoss: threat.qShipLoss,
        });
        if (outcome !== "UNHARMED") {
          qShipsLeft -= 1;
          const target = pendingQShips.shift();
          if (outcome === "SUNK" && target !== undefined) sunkQShips.push(target);
        }
      }
      if (threat.counterAttack === undefined) continue;
      const patrols = counterAttackPatrols(input.victimShips, input.designs);
      const pickKey = `counter-pick/${attacker.warId}/${ship.id}/${input.victimId}/${input.month}`;
      const pickDraw = draw(pickKey);
      const patrol = pickCounterAttackPatrol(patrols, pickDraw, input.drawRange);
      record(pickKey, pickDraw, patrol?.shipId ?? "NONE", TRADE_SUBMARINE_COUNTER_PICK_REASON, {
        pickKey,
        patrols: patrols.map((p) => p.shipId),
      });
      if (patrol === undefined) continue;
      const counterBp = counterAttackChanceBp(threat.counterAttack, patrol);
      const counterKey = `counter/${attacker.warId}/${ship.id}/${input.victimId}/${input.month}`;
      const counterDraw = draw(counterKey);
      const sunk = counterDraw < counterBp;
      record(
        counterKey,
        counterDraw,
        sunk ? "SUNK" : "SURVIVED",
        TRADE_SUBMARINE_COUNTER_ATTACK_REASON,
        { counterKey, patrolId: patrol.shipId, counterBp },
      );
      if (sunk) sunkSubmarines.push({ nationId: attacker.nationId, shipId: ship.id });
    }
  }
  return { hits, unrestrictedHits, sunkQShips, sunkSubmarines };
}
