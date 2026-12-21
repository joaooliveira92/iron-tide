import {
  invasionResultsOf,
  isInvasionSuccess,
  isShipOperational,
  VICTORY_MAJOR_MAX_FRACTION,
  VICTORY_MINOR_MAX_FRACTION,
  victoryLevelOf,
  withInvasionResult,
  type BattleInstance,
  type CampaignSnapshot,
  type VictoryLevel,
} from "@bluewave/campaign";

interface VerdictBattle {
  readonly id?: string;
  readonly attackerId: string;
  readonly defenderId: string;
  readonly attackerFleetIds: readonly string[];
  readonly defenderFleetIds: readonly string[];
  readonly manifestHash?: string | undefined;
}

interface VerdictResult {
  readonly winnerId: string;
  readonly loserId: string;
  readonly damageReport: Record<string, unknown>;
}

export function battleVictoryLevel(
  snapshot: CampaignSnapshot,
  battle: VerdictBattle,
  result: VerdictResult,
): VictoryLevel {
  const loserIsAttacker = result.loserId === battle.attackerId;
  const loserFleetIds = loserIsAttacker ? battle.attackerFleetIds : battle.defenderFleetIds;
  const loserNation = snapshot.nations.get(result.loserId);
  const loserShips = loserNation
    ? loserNation.fleets
        .filter((f) => loserFleetIds.includes(f.id))
        .flatMap((f) => f.ships)
        .filter((s) => isShipOperational(s))
    : [];
  const totalHp = loserShips.reduce((sum, s) => sum + Number(s.hitPoints), 0);
  const lossHp = loserShips.reduce((sum, s) => sum + Number(result.damageReport[s.id] ?? 0), 0);
  const lossFraction = totalHp > 0 ? lossHp / totalHp : 1;
  return victoryLevelOf(
    lossFraction,
    Number(VICTORY_MINOR_MAX_FRACTION),
    Number(VICTORY_MAJOR_MAX_FRACTION),
  );
}

export function recordInvasionVerdict(
  snapshot: CampaignSnapshot,
  battle: BattleInstance | VerdictBattle,
  result: VerdictResult,
): CampaignSnapshot {
  const battleId = battle.id;
  if (battleId === undefined || battle.manifestHash === undefined) return snapshot;
  const manifest = (snapshot.wars.battleManifests ?? []).find(
    (m) => m.manifestHash === battle.manifestHash,
  );
  if (manifest === undefined || manifest.missionType !== "INVASION") return snapshot;
  const results = invasionResultsOf(snapshot.wars);
  const entry = results.find((r) => r.battleId === battleId);
  if (entry === undefined) return snapshot;
  const level = battleVictoryLevel(snapshot, battle, result);
  const success = isInvasionSuccess(result.winnerId === battle.attackerId, level);
  return {
    ...snapshot,
    wars: {
      ...snapshot.wars,
      invasionResults: withInvasionResult(results, {
        ...entry,
        victoryLevel: level,
        outcome: success ? "LANDED" : "REPULSED",
      }),
    },
  };
}
