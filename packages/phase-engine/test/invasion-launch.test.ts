import { snapshotConcurrencyToken } from "@bluewave/campaign";
import { describe, expect, it } from "vite-plus/test";
import {
  INVASION_RULES,
  invasionScenario,
  runInvasion,
  selectColony,
} from "./fixtures/invasion.js";

const contested = () => invasionScenario({ fraShips: 3, gbrFirepower: 20 });
const colonyOwner = (s: ReturnType<typeof invasionScenario>) =>
  s.world.possessions?.find((p) => p.id === "poss_fra_colony")?.nationId;
const hash = snapshotConcurrencyToken;

describe("#1003: invasion launch, escort battle and transfer", () => {
  it("launches, fights the escort battle and transfers the whole area on a major victory", () => {
    const result = runInvasion(contested(), [selectColony], undefined, "seed-0");
    const final = result.finalSnapshot;
    const entry = final.wars.invasionResults?.[0];
    expect(entry).toMatchObject({
      warId: "w1",
      invaderId: "GBR",
      defenderId: "FRA",
      areaId: "fra_colony",
      outcome: "LANDED",
      victoryLevel: "major",
      transferredPossessionIds: ["poss_fra_colony"],
      battleId: "battle_w1_fra_colony_invasion_1880-06",
    });
    expect(final.wars.battles.map((b) => [b.id, b.phase])).toEqual([
      ["battle_w1_fra_colony_invasion_1880-06", "resolved"],
    ]);
    expect(colonyOwner(final)).toBe("GBR");
    expect(final.world.areas.find((a) => a.id === "fra_colony")?.controller).toBe("GBR");
    expect(final.world.areas.find((a) => a.id === "fra_home")?.controller).toBe("FRA");
    expect(final.wars).not.toHaveProperty("invasionTargets");
    const moved = result.eventLedger.all.filter((e) => e.eventType === "PossessionTransferred");
    expect(moved).toHaveLength(1);
    expect(moved[0]?.body).toMatchObject({
      kind: "PossessionTransferred",
      possessionId: "poss_fra_colony",
      fromNationId: "FRA",
      toNationId: "GBR",
    });
  });

  it("repositions defending fleets out of the conquered area to their home area", () => {
    const final = runInvasion(contested(), [selectColony], undefined, "seed-0").finalSnapshot;
    const stranded = final.nations
      .get("FRA")!
      .fleets.flatMap((f) => f.ships)
      .filter((s) => s.locationAreaId === "fra_colony");
    expect(stranded).toEqual([]);
  });

  it("leaves ownership unchanged on a minor victory, keeps the target and records the repulse", () => {
    const result = runInvasion(contested(), [selectColony], undefined, "seed-1");
    const final = result.finalSnapshot;
    expect(final.wars.invasionResults?.[0]).toMatchObject({
      outcome: "REPULSED",
      victoryLevel: "minor",
    });
    expect(colonyOwner(final)).toBe("FRA");
    expect(final.wars.invasionTargets).toHaveLength(1);
    expect(result.eventLedger.all.some((e) => e.eventType === "PossessionTransferred")).toBe(false);
  });

  it("launches nothing without strength superiority and keeps the selection", () => {
    const weak = invasionScenario({ fraShips: 3, gbrFirepower: 1, fraFirepower: 50 });
    const result = runInvasion(weak, [selectColony]);
    expect(result.finalSnapshot.wars.invasionResults?.[0]).toMatchObject({
      outcome: "NO_SUPERIORITY",
      probabilityBp: 0,
    });
    expect(result.finalSnapshot.wars.battles).toEqual([]);
    expect(colonyOwner(result.finalSnapshot)).toBe("FRA");
    expect(result.finalSnapshot.wars.invasionTargets).toHaveLength(1);
    expect(result.randomLedger.all.some((d) => d.streamId === "invasion-launch")).toBe(false);
  });

  it("holds the fleet when the monthly roll fails and records the draw", () => {
    const rules = {
      ...INVASION_RULES,
      launch: { ...INVASION_RULES.launch!, baseBp: 1, maxBp: 1, marginSlopeBp: 0 },
    };
    const result = runInvasion(contested(), [selectColony], rules, "seed-0");
    expect(result.finalSnapshot.wars.invasionResults?.[0]).toMatchObject({
      outcome: "NOT_LAUNCHED",
      probabilityBp: 1,
    });
    expect(result.finalSnapshot.wars.battles).toEqual([]);
    const draw = result.randomLedger.all.find((d) => d.streamId === "invasion-launch");
    expect(draw).toMatchObject({
      entityKey: "w1/fra_colony/1880-06",
      outcome: "HOLD",
      reasonCode: "INVASION_LAUNCH",
    });
  });

  it("lands unopposed when no defending ship is within reach", () => {
    const result = runInvasion(invasionScenario({ fraShips: 0 }), [selectColony]);
    const final = result.finalSnapshot;
    expect(final.wars.invasionResults?.[0]).toMatchObject({
      outcome: "UNOPPOSED",
      transferredPossessionIds: ["poss_fra_colony"],
    });
    expect(final.wars.battles).toEqual([]);
    expect(colonyOwner(final)).toBe("GBR");
  });

  it("does not invade a home area unless the protection is authored off", () => {
    const refused = runInvasion(invasionScenario(), [
      { ...selectColony, areaId: "fra_home" } as typeof selectColony,
    ]);
    expect(refused.collector.all.map((d) => d.code)).toContain("InvasionTargetProtected");
  });

  it("is dormant without a launch section", () => {
    const { launch: _launch, ...dormant } = INVASION_RULES;
    const result = runInvasion(contested(), [selectColony], dormant);
    expect(result.finalSnapshot.wars.battles).toEqual([]);
    expect(result.finalSnapshot.wars).not.toHaveProperty("invasionResults");
    expect(colonyOwner(result.finalSnapshot)).toBe("FRA");
  });

  it("is byte-identical across runs and independent of the target month history", () => {
    const a = runInvasion(contested(), [selectColony], undefined, "seed-0");
    const b = runInvasion(contested(), [selectColony], undefined, "seed-0");
    expect(hash(a.finalSnapshot)).toBe(hash(b.finalSnapshot));
    expect(a.randomLedger.hash()).toBe(b.randomLedger.hash());
    const idle = runInvasion(contested(), [], undefined, "seed-0");
    expect(idle.finalSnapshot.wars).not.toHaveProperty("invasionResults");
  });
});
