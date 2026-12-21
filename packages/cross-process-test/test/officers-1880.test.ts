import { readFileSync } from "node:fs";
import { fleetManagementFromRulesets } from "@bluewave/content-compiler";
import { officerRefusalFor } from "@bluewave/phase-engine";
import { describe, expect, it } from "vite-plus/test";
import { compileProductionCampaign } from "../src/production-pack.js";

interface RosterRow {
  id: string;
  name: string;
  rank: string;
  skill: number;
}

const retired: Record<string, RosterRow[]> = JSON.parse(
  readFileSync(new URL("./fixtures/officer-roster-1880.json", import.meta.url), "utf8"),
);

describe("1880 officers authored as content (#585 slice 1)", () => {
  const { state, bundle } = compileProductionCampaign();

  it("compiles an authored officers collection into the bundle", () => {
    expect(bundle.campaign?.officers).toBeDefined();
    expect(bundle.campaign?.officers?.length).toBe(
      Object.values(retired).reduce((n, rows) => n + rows.length, 0),
    );
  });

  it("keeps every nation's compiled roster identical to the retired generator", () => {
    expect([...state.snapshot.nations.keys()].sort()).toEqual(Object.keys(retired).sort());
    for (const [nationId, rows] of Object.entries(retired)) {
      const officers = state.snapshot.nations.get(nationId)?.officers ?? [];
      expect(officers.map((o) => ({ ...o, skill: o.skill as number }))).toEqual(rows);
    }
  });

  it("authors every division commander from its own nation's roster", () => {
    for (const division of bundle.campaign?.divisions ?? []) {
      if (division.commanderOfficerId === undefined) continue;
      const roster = retired[division.nationId] ?? [];
      expect(roster.map((o) => o.id)).toContain(division.commanderOfficerId);
    }
  });
});

describe("1880 officer rank rules and traits (#585 slice 2)", () => {
  const { state, bundle } = compileProductionCampaign();
  const decoded = fleetManagementFromRulesets(bundle.rulesets);
  const rules = decoded?.ok === true ? decoded.value.officers : undefined;

  it("authors the officer rank rules and every trait modifier in the ruleset", () => {
    expect(decoded?.ok).toBe(true);
    expect(rules?.defaultMinimumRank).toBe("CAPTAIN");
    expect(Object.keys(rules?.traitModifiers ?? {}).sort()).toEqual([
      "AGGRESSIVE",
      "GUNNERY_EXPERT",
      "LOOSE_CANNON",
      "ROF_ENTHUSIAST",
      "TIMID",
    ]);
  });

  it("leaves every authored 1880 commander legal under the rank table", () => {
    let checked = 0;
    for (const [nationId, nation] of state.snapshot.nations) {
      for (const division of nation.divisions) {
        if (division.commanderOfficerId === "VACANT") continue;
        checked += 1;
        expect(
          officerRefusalFor(
            state.snapshot,
            nationId,
            division.divisionId,
            division.commanderOfficerId,
            rules,
          ),
        ).toBeUndefined();
      }
    }
    expect(checked).toBe(14);
  });

  it("gives no compiled officer a trait key", () => {
    for (const nation of state.snapshot.nations.values()) {
      for (const officer of nation.officers ?? []) expect("traits" in officer).toBe(false);
    }
  });
});
