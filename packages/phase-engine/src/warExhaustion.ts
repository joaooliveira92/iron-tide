import { monthIndex, type WarScoreStamp, type WarState } from "@bluewave/campaign";

export interface WarExhaustionPlan {
  readonly stamps: WarScoreStamp[] | undefined;
  readonly exhaustedWarIds: readonly string[];
}

export function planWarExhaustion(
  wars: WarState,
  months: number,
  campaignMonth: string,
  playerNationId: string | undefined,
): WarExhaustionPlan {
  const previous = wars.warScoreStamps ?? [];
  const stamps: WarScoreStamp[] = [];
  const exhaustedWarIds: string[] = [];
  const now = monthIndex(campaignMonth);
  for (const war of wars.wars) {
    if (war.status === "ENDED") continue;
    if (
      playerNationId !== undefined &&
      [
        war.attackerId,
        war.defenderId,
        ...war.attackerSideMembers,
        ...war.defenderSideMembers,
      ].includes(playerNationId)
    )
      continue;
    const stamp = previous.find((entry) => entry.warId === war.id);
    const unchanged =
      stamp !== undefined &&
      stamp.attackerWarScore === war.attackerWarScore &&
      stamp.defenderWarScore === war.defenderWarScore;
    if (!unchanged) {
      stamps.push({
        warId: war.id,
        attackerWarScore: war.attackerWarScore,
        defenderWarScore: war.defenderWarScore,
        sinceMonth: campaignMonth,
      });
      continue;
    }
    if (now - monthIndex(stamp.sinceMonth) >= months) exhaustedWarIds.push(war.id);
    else stamps.push(stamp);
  }
  const same =
    stamps.length === previous.length && stamps.every((entry, index) => entry === previous[index]);
  if (same && exhaustedWarIds.length === 0) return { stamps: wars.warScoreStamps, exhaustedWarIds };
  return { stamps: stamps.length === 0 ? undefined : stamps, exhaustedWarIds };
}
