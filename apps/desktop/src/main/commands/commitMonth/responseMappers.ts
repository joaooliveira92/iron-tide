import type {
  CommitMonthResponse,
  DomainEvent,
  FinancialLedgerEntry,
} from "@bluewave/campaign-engine";
import type { DomainEventBody, DomainEventEnvelope } from "@bluewave/events";
import type { LedgerTransaction } from "@bluewave/phase-engine";
import type { RandomDecision } from "@bluewave/random";

export function sumByCategory(
  entries: readonly LedgerTransaction[],
  categoryIds: readonly string[],
): number {
  return entries
    .filter((entry) => categoryIds.includes(entry.categoryId))
    .reduce((sum, entry) => sum + Number(entry.debit), 0);
}

export function toFinancialLedgerEntries(
  entries: readonly LedgerTransaction[],
): FinancialLedgerEntry[] {
  return entries.map((entry) => ({
    id: entry.transactionId,
    description: entry.reason,
    phase: entry.phaseId,
    amount: Number(entry.newBalance) - Number(entry.previousBalance),
    runningBalance: Number(entry.newBalance),
    ...(entry.requested === undefined
      ? {}
      : { requested: Number(entry.requested), shortfall: Number(entry.shortfall ?? 0) }),
  }));
}

export function toDomainEvents(events: readonly DomainEventEnvelope[]): DomainEvent[] {
  return events.map((event) => ({
    id: event.eventId,
    kind: event.eventType,
    phase: event.aggregateType,
    message: describeDomainEventBody(event.body),
  }));
}

export function toRandomDecisions(
  decisions: readonly RandomDecision[],
): CommitMonthResponse["randomDecisions"] {
  return decisions.map((decision) => ({
    purpose: decision.streamId,
    phase: decision.phase,
    entityKey: decision.entityKey,
    value: decision.draw,
    outcome: decision.outcome,
  }));
}

function describeDomainEventBody(body: DomainEventBody): string {
  switch (body.kind) {
    case "NationBudgetChanged":
      return `${body.nationId}: treasury ${String(body.previousTreasury)} -> ${String(body.newTreasury)} (${body.reason})`;
    case "ConstructionProgressed":
      return `${body.nationId}: project ${body.projectId} work ${String(body.previousWork)} -> ${String(body.newWork)}`;
    case "ConstructionDelayed":
      return `${body.nationId}: project ${body.projectId} delayed in ${body.delayMonth} (${body.reason})`;
    case "ConstructionOverrun":
      return `${body.nationId}: project ${body.projectId} overran in ${body.overrunMonth} (${body.reason}; ${String(body.amount)} work added)`;
    case "ShipDelivered":
      return `${body.nationId}: ship ${body.shipName} (${body.shipId}) delivered in ${body.deliveredMonth}`;
    case "ShipRebuilt":
      return `${body.nationId}: ship ${body.shipId} rebuilt from ${body.fromDesignVersionId} to ${body.toDesignVersionId}`;
    case "ConstructionProjectCancelled":
      return `${body.nationId}: project ${body.projectId} cancelled (${body.reason}; ${String(body.lostAmount)} lost)`;
    case "ResearchProgressed":
      return `${body.nationId}: ${body.techId} progress ${String(body.previousPoints)} -> ${String(body.newPoints)}`;
    case "BattleInitiated":
      return `Battle ${body.battleId}: ${body.attackerId} vs ${body.defenderId} in ${body.areaId}`;
    case "BattleResolved":
      return `Battle ${body.battleId}: ${body.winnerId} defeated ${body.loserId}`;
    case "TechnologyDiscovered":
      return `${body.nationId} discovered ${body.techId}`;
    case "ShipReadinessChanged":
      return `${body.nationId}: ship ${body.shipId} ${body.fromReadiness} -> ${body.toReadiness} (${body.reason})`;
    case "ShipStationAssignmentChanged":
      return `${body.nationId}: ship ${body.shipId} station ${body.fromAssignment} -> ${body.toAssignment} (${body.reason})`;
    case "BattleOfferAnswered":
      return `${body.nationId}: battle ${body.battleId} offer ${body.response === "delegate" ? "delegated to staff" : "accepted"} (${body.missionType}, ${body.resolutionMode})`;
    case "BattleDeclined":
      return `${body.nationId}: battle ${body.battleId} declined in ${body.areaId} (${body.missionType}; ${String(body.victoryPointCost)} victory points lost, ${body.reasonCode})`;
    case "DeclineThresholdReached":
      return `${body.nationId}: declined-battle count ${String(body.count)} reached the threshold of ${String(body.threshold)} (${body.scope} scope)`;
    case "EnemyDeclinedBattle":
      return `${body.nationId}: ${body.enemyNationId} declined battle ${body.battleId} in ${body.areaId} (${body.missionType}); no battle took place`;
    case "DivisionExperienceChanged":
      return `${body.nationId}: division ${body.divisionId} experience ${String(body.before)} to ${String(body.after)} (${body.reasonCode}, ${body.sourceId})`;
    case "PrestigeChanged":
      return `${body.nationId}: prestige ${String(body.before)} to ${String(body.after)} (${String(body.delta)}; ${body.reasonCode}, ${body.ruleKind})`;
    case "UnrestChanged":
      return `${body.nationId}: unrest ${String(body.before)} to ${String(body.after)} (${String(body.delta)}; ${body.reasonCode})`;
    case "UnrestConsequence":
      return `${body.nationId}: ${body.consequence.toLowerCase()} at unrest ${String(body.unrest)} (rate ${String(body.rateBeforeBp)} to ${String(body.rateAfterBp)} bp${body.careerEnded ? ", career ended" : ""})`;
    case "FleetExerciseScheduled":
      return `${body.nationId}: fleet exercise set for ${body.month} with ${String(body.shipIds.length)} ships (${body.shipIds.join(", ")})`;
    case "FleetExerciseCompleted":
      return `${body.nationId}: fleet exercise held in ${body.month} with ${String(body.shipIds.length)} ships (${String(body.experienceGained)} experience gained)`;
    case "ExerciseTensionRaised":
      return `${body.nationId}: exercise raised tension with ${body.otherNationId} from ${String(body.before)} to ${String(body.after)}`;
    case "TradeProtectionAssessed":
      return `${body.nationId}: trade protection ${String(body.assigned)} of ${String(body.quota)} ships on duty (short ${String(body.shortfall)})`;
    case "MerchantLossSuffered":
      return `${body.nationId}: merchant shipping lost ${String(body.lossBp)} bp (pool ${String(body.poolBefore)} to ${String(body.poolAfter)}; ${String(body.raiderHits)} raider hits, ${String(body.submarineHits)} submarine hits${body.pressureHit ? ", shortfall pressure" : ""})`;
    case "FuelShortageSuffered":
      return `${body.nationId}: fuel shortage in ${body.month} (${String(body.nationBp)} bp, ${String(body.warMonths)} war months${body.blockaded ? ", blockaded" : ""}); ${String(body.affectedShipIds.length)} ships affected, ${String(body.cancelledMoveFleetIds.length)} moves cancelled`;
    case "RaiderEngaged":
      return `${body.nationId}: raider ${body.shipId} ${body.encounter === "BREAKOUT" ? "broke out against" : "intercepted raiding"} ${body.victimNationId} in ${body.month}: ${body.outcome} (${String(body.damageBp)} bp damage)`;
    case "SubmarineWarshipAttacked":
      return `${body.nationId}: submarine ${body.boatId} attacked ${body.victimNationId} warship ${body.victimShipId} in ${body.month}: ${body.outcome} (${String(body.damageBp)} bp damage)`;
    case "TreatyRatified":
      return `arms treaty ratified in ${body.signedMonth} by ${body.signatories.join(", ")} until ${body.expiresMonth}; ${String(body.cancelledProjectCount)} non-compliant builds cancelled`;
    case "TreatyBreachExposed":
      return `${body.nationId}: covert arms treaty breach exposed in ${body.month} (tension +${String(body.tensionRaised)}, prestige -${String(body.prestigeLost)})`;
    case "TreatyEnded":
      return `arms treaty ended in ${body.month} (${body.reason.toLowerCase()})${body.rearmamentAlert ? "; rearmament alert" : ""}`;
    case "RaiderInterned":
      return `${body.nationId}: raider ${body.shipId} interned until the war ends (${body.cause})`;
    case "NeutralWarEntered":
      return `${body.nationId}: declared war on ${body.targetNationId} in ${body.month} (tension ${String(body.tension)} after unrestricted submarine incidents)`;
    case "RaiderReleased":
      return `${body.nationId}: raider ${body.shipId} released from internment`;
    case "PresenceShortfall":
      return `${body.nationId}: presence in ${body.areaId} short by ${body.shortfallTons} t (${body.presentTons} of ${body.requiredTons} t)`;
    case "PrestigeLossRequested":
      return `${body.nationId}: prestige loss requested for a presence shortfall of ${body.shortfallTons} t in ${body.areaId}`;
    case "RevoltPressureRequested":
      return `${body.nationId}: revolt pressure requested for a presence shortfall of ${body.shortfallTons} t in ${body.areaId}`;
    case "ShipDetachedToFleet":
      return `${body.nationId}: ship ${body.shipId} detached from fleet ${body.fromFleetId} into fleet ${body.toFleetId} in ${body.areaId}`;
    case "ShipRemovedFromDivision":
      return `${body.nationId}: ship ${body.shipId} left division ${body.divisionId}${body.divisionDissolved ? " (division dissolved)" : ""} (${body.reason})`;
    case "ForeignStationShipMoved":
      return `${body.nationId}: foreign-station ship ${body.shipId} sailed ${body.fromAreaId} -> ${body.toAreaId} toward ${body.targetAreaId}`;
    case "PossessionTransferred":
      return `${body.toNationId}: took possession ${body.possessionId} in ${body.areaId} from ${body.fromNationId} under war ${body.warId}`;
    case "ForeignStationNoRoute":
      return `${body.nationId}: foreign-station ship ${body.shipId} in ${body.areaId} has no route to ${body.targetAreaId}`;
  }
}
