import type { FleetOfficerRules } from "@bluewave/content-schema";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { describe, expect, it } from "vite-plus/test";
import { applyOfficerCommand } from "../src/officerAssignmentCheck.js";

const zero = { accuracyBp: 0, rateOfFireBp: 0, misunderstoodOrderBp: 0 };
const rules: FleetOfficerRules = {
  defaultMinimumRank: "CAPTAIN",
  rankRules: [{ shipTypes: ["BB"], minimumDivisionShips: 2, minimumRank: "COMMODORE" }],
  commanderlessSingleShipTypes: [],
  traitModifiers: {
    ROF_ENTHUSIAST: zero,
    GUNNERY_EXPERT: zero,
    AGGRESSIVE: zero,
    TIMID: zero,
    LOOSE_CANNON: zero,
  },
};

function snapshotWith(shipOrder: string[]) {
  const ship = (id: string) => ({ id, designVersionId: "" });
  const nation = {
    fleets: [{ ships: shipOrder.map(ship) }],
    designs: new Map(),
    officers: [
      { id: "cpt", name: "C", rank: "CAPTAIN", skill: 50 },
      { id: "com", name: "M", rank: "COMMODORE", skill: 50 },
    ],
    divisions: [
      {
        divisionId: "d1",
        shipOrder,
        flagshipShipId: shipOrder[0],
        commanderOfficerId: "VACANT",
        experience: 20,
        cohesion: 30,
        aggregateHash: "",
      },
    ],
  };
  return {
    nations: new Map([["GBR", nation]]),
    designs: new Map(),
  } as never;
}

function assign(officerId: string, ships: string[], withRules: boolean) {
  const collector = new DiagnosticCollector();
  const next = applyOfficerCommand(
    snapshotWith(ships),
    { type: "AssignOfficer", nationId: "GBR", divisionId: "d1", officerId } as never,
    "1880-01",
    collector,
    withRules ? rules : undefined,
  );
  return {
    collector,
    commander: next.nations.get("GBR")?.divisions[0]?.commanderOfficerId,
  };
}

describe("officer rank rules at the apply step (#585 slice 2)", () => {
  it("refuses a captain for a two-ship battleship division and leaves the commander vacant", () => {
    const { collector, commander } = assign("cpt", ["s1", "s2"], true);
    expect(collector.hasErrors).toBe(true);
    expect(collector.all[0]?.code).toBe("OFFICER_RANK_INELIGIBLE");
    expect(commander).toBe("VACANT");
  });

  it("accepts a commodore for the same division", () => {
    const { collector, commander } = assign("com", ["s1", "s2"], true);
    expect(collector.hasErrors).toBe(false);
    expect(commander).toBe("com");
  });

  it("accepts a captain for a single battleship", () => {
    expect(assign("cpt", ["s1"], true).commander).toBe("cpt");
  });

  it("applies no rank rule when the ruleset carries none", () => {
    expect(assign("cpt", ["s1", "s2"], false).commander).toBe("cpt");
  });
});
