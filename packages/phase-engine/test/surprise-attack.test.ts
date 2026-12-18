import { snapshotConcurrencyToken } from "@bluewave/campaign";
import { describe, expect, it } from "vite-plus/test";
import { INVASION_RULES, invasionScenario, runInvasion } from "./fixtures/invasion.js";

const trait = ["surprise_attack"] as const;
const surpriseWar = (extra: Parameters<typeof invasionScenario>[0] = {}) =>
  invasionScenario({
    declared: true,
    fraShips: 2,
    fraLaidUp: true,
    gbrTraits: trait,
    ...extra,
  });
const entryOf = (r: ReturnType<typeof runInvasion>) => r.finalSnapshot.wars.invasionResults?.[0];

describe("#1004: pre-1925 surprise attack at war start", () => {
  it("strikes the anchored fleet on the first turn of a war, laid-up ships included", () => {
    const result = runInvasion(surpriseWar(), []);
    expect(entryOf(result)).toMatchObject({
      outcome: "SURPRISE_STRUCK",
      invaderId: "GBR",
      defenderId: "FRA",
      areaId: "fra_colony",
      probabilityBp: 10_000,
    });
    const battle = result.finalSnapshot.wars.battles.find((b) => b.id.includes("surprise"));
    expect(battle?.id).toBe("battle_w1_fra_colony_surprise_fleet_battle_1880-06");
    expect(battle?.phase).toBe("resolved");
    const manifest = result.finalSnapshot.wars.battleManifests?.find(
      (m) => m.battleId === battle?.id,
    );
    expect(manifest).toMatchObject({
      engagementKind: "SURPRISE_ATTACK",
      surprisedSideId: "DEFENDER",
      surprisedCrewBp: 6000,
      acceptanceClass: "OPERATIONALLY_UNAVOIDABLE",
    });
    expect(manifest?.persistentAssets).toContain("f1");
    expect(result.finalSnapshot.wars.wars.find((w) => w.id === "w1")?.status).toBe("ACTIVE");
  });

  it("does nothing without the trait", () => {
    const result = runInvasion(surpriseWar({ gbrTraits: [] }), []);
    expect(result.finalSnapshot.wars).not.toHaveProperty("invasionResults");
    expect(result.finalSnapshot.wars.battles.some((b) => b.id.includes("surprise"))).toBe(false);
  });

  it("resolves as no opportunity from 1925 onward and logs it", () => {
    const result = runInvasion(surpriseWar({ startYear: 1925 }), []);
    expect(entryOf(result)).toMatchObject({ outcome: "SURPRISE_NONE" });
    expect(result.finalSnapshot.wars.battles.some((b) => b.id.includes("surprise"))).toBe(false);
    const before = runInvasion(surpriseWar({ startYear: 1924 }), []);
    expect(entryOf(before)?.outcome).toBe("SURPRISE_STRUCK");
  });

  it("reports no opportunity when no strike ship is within reach", () => {
    const rules = {
      ...INVASION_RULES,
      surprise: { ...INVASION_RULES.surprise!, strikeHullTypes: ["torpedo_boat"] },
    };
    const result = runInvasion(surpriseWar(), [], rules);
    expect(entryOf(result)).toMatchObject({ outcome: "SURPRISE_NONE" });
    expect(result.finalSnapshot.wars.battles.some((b) => b.id.includes("surprise"))).toBe(false);
  });

  it("lowers the chance on a repeat war between the same pair", () => {
    const rules = {
      ...INVASION_RULES,
      surprise: { ...INVASION_RULES.surprise!, baseChanceBp: 8000 },
    };
    const first = runInvasion(surpriseWar(), [], rules);
    expect(entryOf(first)?.probabilityBp).toBe(8000);
    const repeat = runInvasion(surpriseWar({ priorWars: 2 }), [], rules);
    expect(entryOf(repeat)?.probabilityBp).toBe(3000);
    const drawn = repeat.randomLedger.all.find((d) => d.streamId === "surprise-attack");
    expect(drawn?.entityKey).toBe("w1/1880-06");
  });

  it("is deterministic for a seed and ignores a war that has already started", () => {
    const a = runInvasion(surpriseWar(), [], undefined, "s");
    const b = runInvasion(surpriseWar(), [], undefined, "s");
    expect(snapshotConcurrencyToken(a.finalSnapshot)).toBe(
      snapshotConcurrencyToken(b.finalSnapshot),
    );
    const running = runInvasion(invasionScenario({ gbrTraits: trait, fraShips: 2 }), []);
    expect(running.finalSnapshot.wars).not.toHaveProperty("invasionResults");
  });
});
