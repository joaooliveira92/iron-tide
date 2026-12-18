import { describe, it, expect } from "vite-plus/test";
import {
  generateBattles,
  isSurpriseEngagement,
  type ScriptedEngagement,
} from "@bluewave/combat/generation";
import { buildGenerationSnapshot, buildShip } from "../fixtures/generation-fixture.js";

const ship = (id: string, area: string, readiness?: "RESERVE" | "MOTHBALLED") => ({
  ...buildShip({
    id,
    classId: "cruiser",
    shipType: "CL",
    locationAreaId: area,
    firepower: 10,
    hitPoints: 40,
  }),
  ...(readiness === undefined ? {} : { readiness }),
});

const snapshot = () =>
  buildGenerationSnapshot(
    [ship("gb_1", "area_far"), ship("gb_2", "area_far")],
    [ship("fra_1", "area_target"), ship("fra_2", "area_target", "RESERVE")],
  );

const invasion: ScriptedEngagement = {
  missionType: "INVASION",
  engagementKind: "ORDINARY",
  warId: "war_1",
  areaId: "area_target",
  attackerNationId: "GBR",
  defenderNationId: "FRA",
  attackerShipIds: ["gb_1", "gb_2"],
  defenderShipIds: ["fra_1"],
};

const run = (scripted: readonly ScriptedEngagement[]) =>
  generateBattles({
    snapshot: snapshot(),
    campaignMonth: "1880-02",
    campaignSeed: "seed",
    rngVersion: "1",
    formulaVersion: "1",
    rulesetVersion: "1",
    contentVersion: "0.3.0",
    resolveStrength: () => 20,
    resolveShipType: () => "CL",
    resolveReadiness: () => 80,
    scriptedEngagements: scripted,
  });

describe("scripted engagements (invasion and surprise attack)", () => {
  it("generates nothing without a scripted engagement", () => {
    expect(run([]).manifests).toEqual([]);
  });

  it("builds an unavoidable INVASION from named ships in different areas", () => {
    const result = run([invasion]);
    expect(result.manifests).toHaveLength(1);
    const manifest = result.manifests[0]!;
    expect(manifest.missionType).toBe("INVASION");
    expect(manifest.areaId).toBe("area_target");
    expect(manifest.acceptanceClass).toBe("OPERATIONALLY_UNAVOIDABLE");
    expect(manifest.battleId).toBe("battle_war_1_area_target_invasion_1880-02");
    expect([...manifest.persistentAssets].sort()).toEqual(["fra_1", "gb_1", "gb_2"]);
    expect(manifest.engagementKind).toBeUndefined();
  });

  it("is reproducible", () => {
    expect(run([invasion]).manifests).toEqual(run([invasion]).manifests);
  });

  it("rejects an invasion whose defender side is empty", () => {
    const result = run([{ ...invasion, defenderShipIds: [] }]);
    expect(result.manifests).toEqual([]);
  });

  it("includes laid-up defenders and flags them surprised in a surprise attack", () => {
    const surprise: ScriptedEngagement = {
      ...invasion,
      missionType: "FLEET_BATTLE",
      engagementKind: "SURPRISE_ATTACK",
      defenderShipIds: ["fra_1", "fra_2"],
      surprisedCrewBp: 6000,
    };
    expect(isSurpriseEngagement(surprise)).toBe(true);
    const manifest = run([surprise]).manifests[0]!;
    expect(manifest.battleId).toBe("battle_war_1_area_target_surprise_fleet_battle_1880-02");
    expect(manifest.acceptanceClass).toBe("OPERATIONALLY_UNAVOIDABLE");
    expect(manifest.engagementKind).toBe("SURPRISE_ATTACK");
    expect(manifest.surprisedSideId).toBe("DEFENDER");
    expect(manifest.surprisedCrewBp).toBe(6000);
    expect(manifest.persistentAssets).toContain("fra_2");
  });

  it("refuses a laid-up defender in an ordinary engagement", () => {
    const ordinary = { ...invasion, defenderShipIds: ["fra_2"] };
    expect(run([ordinary]).manifests).toEqual([]);
  });
});
