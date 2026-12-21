import type { FleetOfficerRules } from "@bluewave/content-schema";
import { describe, expect, it } from "vite-plus/test";
import {
  officerAccuracyBp,
  officerAssignmentRefusal,
  officerTraitModifiers,
  requiredOfficerRank,
} from "../src/index.js";

const zero = { accuracyBp: 0, rateOfFireBp: 0, misunderstoodOrderBp: 0 };

const rules: FleetOfficerRules = {
  defaultMinimumRank: "CAPTAIN",
  rankRules: [
    {
      shipTypes: ["CL", "CA", "B", "BB", "BC", "CV", "CVL"],
      minimumDivisionShips: 2,
      minimumRank: "COMMODORE",
    },
  ],
  commanderlessSingleShipTypes: ["DD"],
  traitModifiers: {
    ROF_ENTHUSIAST: { ...zero, rateOfFireBp: 500 },
    GUNNERY_EXPERT: { ...zero, accuracyBp: 500 },
    AGGRESSIVE: { ...zero, rateOfFireBp: 250 },
    TIMID: { ...zero, rateOfFireBp: -250 },
    LOOSE_CANNON: { ...zero, misunderstoodOrderBp: 1000 },
  },
};

const request = (over: Partial<Parameters<typeof officerAssignmentRefusal>[1]>) => ({
  officerId: "off_x_1",
  rank: "CAPTAIN" as const,
  divisionId: "div_x",
  flagshipType: "BB" as const,
  shipCount: 1,
  ...over,
});

describe("officer rank rules (#585 slice 2)", () => {
  it("lets a captain command a single heavy ship", () => {
    expect(officerAssignmentRefusal(rules, request({}))).toBeUndefined();
  });

  it("refuses a captain for a division of two or more heavy ships with a tagged reason", () => {
    const refusal = officerAssignmentRefusal(rules, request({ shipCount: 2 }));
    expect(refusal?._tag).toBe("OfficerRankInsufficient");
    expect(refusal?.code).toBe("OFFICER_RANK_INELIGIBLE");
    if (refusal?._tag === "OfficerRankInsufficient") {
      expect(refusal.requiredRank).toBe("COMMODORE");
      expect(refusal.rank).toBe("CAPTAIN");
    }
  });

  it("accepts flag ranks for a heavy division", () => {
    for (const rank of ["COMMODORE", "REAR_ADMIRAL"] as const) {
      expect(officerAssignmentRefusal(rules, request({ rank, shipCount: 4 }))).toBeUndefined();
    }
  });

  it("lets a captain command a destroyer division but not a single destroyer", () => {
    expect(
      officerAssignmentRefusal(rules, request({ flagshipType: "DD", shipCount: 3 })),
    ).toBeUndefined();
    const refusal = officerAssignmentRefusal(rules, request({ flagshipType: "DD", shipCount: 1 }));
    expect(refusal?._tag).toBe("CommanderNotApplicable");
    expect(refusal?.code).toBe("OFFICER_COMMAND_NOT_APPLICABLE");
  });

  it("requires only the default rank outside the ruled ship types", () => {
    expect(requiredOfficerRank(rules, "SS", 5)).toBe("CAPTAIN");
    expect(requiredOfficerRank(rules, "CL", 1)).toBe("CAPTAIN");
    expect(requiredOfficerRank(rules, "CL", 2)).toBe("COMMODORE");
  });
});

describe("officer trait modifiers (#585 slice 2)", () => {
  it("a trait changes only its declared modifier", () => {
    expect(officerTraitModifiers(["GUNNERY_EXPERT"], rules)).toEqual({ ...zero, accuracyBp: 500 });
    expect(officerTraitModifiers(["LOOSE_CANNON"], rules)).toEqual({
      ...zero,
      misunderstoodOrderBp: 1000,
    });
  });

  it("no traits means no modifier and an unchanged accuracy", () => {
    expect(officerTraitModifiers(undefined, rules)).toEqual(zero);
    expect(officerAccuracyBp(70)).toBe(10_400);
    expect(officerAccuracyBp(70, 500)).toBe(10_900);
  });
});
