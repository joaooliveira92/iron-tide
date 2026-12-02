import type { CampaignSnapshot } from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import type { InvasionRules } from "@bluewave/content-schema";
import { describe, expect, it } from "vite-plus/test";
import { buildStrategicMapView } from "../src/strategic-map.js";
import { fixtureNation, fixtureSnapshot } from "./fixtures.js";

const RULES: InvasionRules = {
  sectionVersion: 1,
  routeDistanceUnit: "km",
  defaultRangeNm: 1000,
  modifiers: {
    amphibiousPerTechBp: 500,
    globalNavalPowerBp: 2500,
    surpriseAttackBp: 1500,
    surpriseAttackWindowMonths: 12,
    blockadeReductionBp: 3000,
  },
  homeAreaProtected: true,
  provenance: {
    sourceStatus: "BALANCE_TARGET",
    confidence: "LOW",
    kind: "balance_adjustment",
    sources: [],
    note: "fixture",
  },
};

function snapshot(selected = false): CampaignSnapshot {
  return fixtureSnapshot(
    [
      fixtureNation({ id: "uk", name: "Britain", tag: "GBR" }),
      fixtureNation({ id: "france", name: "France", tag: "FRA", homeAreaId: "fra_home" }),
    ],
    [],
    {
      world: {
        areas: [
          { id: "uk_home", name: "UK", type: "coastal", controller: "uk" },
          { id: "sea_a", name: "A", type: "sea" },
          { id: "fra_colony", name: "Colony", type: "coastal", controller: "france" },
          { id: "fra_home", name: "France", type: "coastal", controller: "france" },
        ],
        routes: [
          { id: "r1", from: "uk_home", to: "sea_a", type: "sea", distance: SafeInt(921) },
          { id: "r2", from: "sea_a", to: "fra_colony", type: "sea", distance: SafeInt(931) },
          { id: "r3", from: "sea_a", to: "fra_home", type: "sea", distance: SafeInt(10) },
        ],
        ports: [
          { id: "p1", name: "Portsmouth", areaId: "uk_home", nationId: "uk", level: SafeInt(1) },
        ],
        possessions: [
          { id: "pu", nationId: "uk", areaId: "uk_home" },
          { id: "pc", nationId: "france", areaId: "fra_colony" },
          { id: "ph", nationId: "france", areaId: "fra_home" },
        ],
      },
      wars: {
        wars: [
          {
            id: "w1",
            attackerSideId: "a",
            defenderSideId: "d",
            attackerSideMembers: ["uk"],
            defenderSideMembers: ["france"],
            attackerWarScore: 0,
            defenderWarScore: 0,
            attackerId: "uk",
            defenderId: "france",
            startDate: "1880-01",
            status: "ACTIVE",
          },
        ],
        battles: [],
        participantMemberships: [],
        blockadeState: [],
        battleManifests: [],
        ...(selected
          ? {
              invasionTargets: [
                { warId: "w1", invaderId: "uk", areaId: "fra_colony", month: "1880-01" },
              ],
            }
          : {}),
      },
    },
  );
}

describe("buildStrategicMapView invasion extension point", () => {
  it("leaves the view unchanged and carries no invasion key without the ruleset", () => {
    const view = buildStrategicMapView(snapshot(), "uk");
    expect("invasion" in view).toBe(false);
  });

  it("reports range, candidates and the selected target for the viewer's active wars", () => {
    const view = buildStrategicMapView(snapshot(true), "uk", { invasion: RULES });
    expect(view.invasion).toEqual([
      {
        warId: "w1",
        rangeNm: 1000,
        modifiers: [],
        selectedAreaId: "fra_colony",
        candidates: [
          { areaId: "fra_colony", distanceKm: 1852, withinRange: true, protectedHome: false },
          { areaId: "fra_home", distanceKm: 931, withinRange: true, protectedHome: true },
        ],
      },
    ]);
  });

  it("reports nothing for a nation that is not at war and is deterministic", () => {
    expect(buildStrategicMapView(snapshot(), "france", { invasion: RULES }).invasion).toEqual([
      {
        warId: "w1",
        rangeNm: 1000,
        modifiers: [],
        selectedAreaId: null,
        candidates: [
          { areaId: "uk_home", distanceKm: null, withinRange: false, protectedHome: false },
        ],
      },
    ]);
    const a = JSON.stringify(buildStrategicMapView(snapshot(), "uk", { invasion: RULES }));
    const b = JSON.stringify(buildStrategicMapView(snapshot(), "uk", { invasion: RULES }));
    expect(a).toBe(b);
  });
});
