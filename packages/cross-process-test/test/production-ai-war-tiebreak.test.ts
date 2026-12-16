import type { CampaignSlot, CampaignSnapshot, WarDeclaration } from "@bluewave/campaign";
import type { CommandIdempotencyMap, CommandLifecycle } from "@bluewave/commands";
import { AiCommandGenerator, decideWarDeclaration, planWar } from "@bluewave/ai";
import { warDeclarationFromRulesets } from "@bluewave/content-compiler";
import { describe, expect, it } from "vite-plus/test";

import { compileProductionCampaign } from "../src/production-pack.js";

const LESSER = "france";
const GREATER = "italy";
const EARLIER = "austria_hungary";

const { state, bundle } = compileProductionCampaign();
const decoded = warDeclarationFromRulesets(bundle.rulesets);
if (decoded === undefined || !decoded.ok) throw new Error("production warDeclaration missing");
const rules = decoded.value;

function hot(pair: readonly [string, string]): boolean {
  return pair.includes(LESSER) && (pair.includes(GREATER) || pair.includes(EARLIER));
}

const base: CampaignSnapshot = {
  ...state.snapshot,
  politics: {
    ...state.snapshot.politics,
    relations: state.snapshot.politics.relations.map((relation) => ({
      ...relation,
      tension: hot([relation.nationA, relation.nationB]) ? rules.tensionThreshold + 1 : 0,
    })),
  },
};

function declaredOn(snapshot: CampaignSnapshot, nationId: string): string[] {
  const generator = new AiCommandGenerator({
    campaignId: snapshot.campaignId,
    turnNumber: snapshot.turnNumber,
    expectedSnapshotHash: "a".repeat(64),
  });
  const lifecycle = { process: () => ({ type: "success" }) } as never as CommandLifecycle;
  const plan = planWar(
    generator,
    snapshot,
    lifecycle,
    {} as CampaignSlot,
    new Map() as never as CommandIdempotencyMap,
    nationId,
    { rules },
  );
  return plan.accepted.flatMap((envelope) =>
    envelope.body.type === "DeclareWar" ? [envelope.body.targetNationId] : [],
  );
}

function withLiveWar(attackerId: string, defenderId: string): CampaignSnapshot {
  const war: WarDeclaration = {
    id: "war_other",
    attackerSideId: "side_a",
    defenderSideId: "side_d",
    attackerSideMembers: [attackerId],
    defenderSideMembers: [defenderId],
    attackerWarScore: 0,
    defenderWarScore: 0,
    attackerId,
    defenderId,
    startDate: "1880-01",
    status: "ACTIVE",
  };
  return { ...base, wars: { ...base.wars, wars: [...base.wars.wars, war] } };
}

describe("AI-versus-AI mutual declaration tiebreak (#1250)", () => {
  it("starts from a pair that both sides could declare on", () => {
    expect(decideWarDeclaration(base, LESSER, GREATER, rules).declare).toBe(true);
    expect(decideWarDeclaration(base, GREATER, LESSER, rules).declare).toBe(true);
    expect(decideWarDeclaration(base, LESSER, EARLIER, rules).declare).toBe(true);
    expect(decideWarDeclaration(base, GREATER, EARLIER, rules).declare).toBe(false);
  });

  it("opens the pair war from the greater nation when the lesser prefers an earlier target", () => {
    expect(declaredOn(base, LESSER)).toEqual([EARLIER]);
    expect(declaredOn(base, GREATER)).toEqual([LESSER]);
  });

  it("opens the pair war from the greater nation when the lesser is already at war", () => {
    const busy = withLiveWar(LESSER, "uk");
    expect(declaredOn(busy, LESSER)).toEqual([]);
    expect(declaredOn(busy, GREATER)).toEqual([LESSER]);
  });

  it("still defers to the lesser nation when it declares on the greater one", () => {
    const only: CampaignSnapshot = {
      ...base,
      politics: {
        ...base.politics,
        relations: base.politics.relations.map((relation) => ({
          ...relation,
          tension:
            relation.nationA === relation.nationB || !hot([relation.nationA, relation.nationB])
              ? 0
              : [relation.nationA, relation.nationB].includes(EARLIER)
                ? 0
                : rules.tensionThreshold + 1,
        })),
      },
    };
    expect(declaredOn(only, LESSER)).toEqual([GREATER]);
    expect(declaredOn(only, GREATER)).toEqual([]);
  });
});

describe("AI-versus-AI pile-on (#1250 item 2)", () => {
  const VICTIM = "spain";
  const attackers = [GREATER, EARLIER];

  it("lets several nations declare on the same third nation in one month", () => {
    const pile: CampaignSnapshot = {
      ...base,
      politics: {
        ...base.politics,
        relations: base.politics.relations.map((relation) => {
          const pair = [relation.nationA, relation.nationB];
          const hotPair =
            relation.nationA !== relation.nationB &&
            pair.includes(VICTIM) &&
            attackers.some((attacker) => pair.includes(attacker));
          return { ...relation, tension: hotPair ? rules.tensionThreshold + 1 : 0 };
        }),
      },
    };
    expect(attackers.map((attacker) => declaredOn(pile, attacker))).toEqual([[VICTIM], [VICTIM]]);
  });
});
