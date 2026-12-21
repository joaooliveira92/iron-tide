import type { ArmsTreatyRules } from "@bluewave/content-schema";
import { describe, expect, it } from "vite-plus/test";
import {
  addTreatyMonths,
  checkOrderAgainstTreaty,
  conferenceEligible,
  planRatification,
  treatyExpired,
  type ActiveTreaty,
  type NationState,
  type TreatyDesignView,
} from "../src/index.js";

const rules: ArmsTreatyRules = {
  sectionVersion: 1,
  conference: { firstYear: 1906, tensionFloor: 3, chanceBp: 150 },
  durationMonths: 120,
  classes: [
    { id: "capital", hullTypes: ["battleship"], maxDisplacementTonnes: 35_000, maxCaliberMm: 406 },
  ],
  quota: { headroomBp: 11_000, floorTonnes: 10_000 },
  salvageBp: 5_000,
  cheating: {
    displacementBp: 1_000,
    forbiddenGovernments: ["liberal_democracy"],
    detectionBp: 600,
    scandalTension: 3,
    scandalPrestige: 2,
  },
  provenance: {
    sourceStatus: "BALANCE_TARGET",
    confidence: "LOW",
    kind: "balance_adjustment",
    sources: [],
    note: "fixture",
  },
};

function design(id: string, tonnes: number, caliberMm: number, hullType = "battleship") {
  return {
    designVersionId: id,
    hullType,
    normalizedDisplacementKg: tonnes * 1000,
    mainGunsCaliber: caliberMm * 1000,
  } satisfies TreatyDesignView;
}

const designs = new Map<string, TreatyDesignView>([
  ["legal", design("legal", 30_000, 380)],
  ["heavy", design("heavy", 38_000, 380)],
  ["huge", design("huge", 40_000, 380)],
  ["bigGun", design("bigGun", 30_000, 430)],
  ["old", design("old", 20_000, 300)],
]);

function nation(
  id: string,
  governmentType: string,
  projects: { id: string; design: string; paid: number }[] = [],
  ships: string[] = [],
): NationState {
  return {
    id,
    isPlayable: true,
    isAI: false,
    governmentType,
    fleets: [
      {
        id: `${id}-f`,
        nationId: id,
        name: "f",
        locationAreaId: "a",
        ships: ships.map((designVersionId, index) => ({
          id: `${id}-s${String(index)}`,
          designVersionId,
          isUnderConstruction: false,
        })),
      },
    ],
    constructionProjects: projects.map((p) => ({
      id: p.id,
      type: "ship",
      projectType: "NEW_CONSTRUCTION",
      designVersionId: p.design,
      paidWork: p.paid,
      status: "ACTIVE",
    })),
  } as never;
}

function ratified(nations: NationState[]): ActiveTreaty {
  return planRatification(rules, "1906-03", new Map(nations.map((n) => [n.id, n])), designs).treaty;
}

describe("arms treaty order checks", () => {
  const liberal = nation("gbr", "liberal_democracy", [], ["old"]);
  const autocrat = nation("rus", "autocratic", [], ["old"]);
  const treaty = {
    ...ratified([liberal, autocrat]),
    quotasKg: { gbr: 500_000_000, rus: 500_000_000 },
  };

  it("accepts a compliant design", () => {
    expect(checkOrderAgainstTreaty(treaty, liberal, designs.get("legal")!, designs)).toEqual({
      ok: true,
      covert: false,
    });
  });

  it("rejects over-cap displacement for a liberal democracy", () => {
    const verdict = checkOrderAgainstTreaty(treaty, liberal, designs.get("heavy")!, designs);
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.rejection._tag).toBe("TreatyDisplacementExceeded");
  });

  it("lets a non-liberal nation cheat by up to 10 percent, covertly", () => {
    expect(checkOrderAgainstTreaty(treaty, autocrat, designs.get("heavy")!, designs)).toEqual({
      ok: true,
      covert: true,
    });
    const huge = checkOrderAgainstTreaty(treaty, autocrat, designs.get("huge")!, designs);
    expect(huge.ok).toBe(false);
  });

  it("never allows calibre cheating", () => {
    const verdict = checkOrderAgainstTreaty(treaty, autocrat, designs.get("bigGun")!, designs);
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.rejection._tag).toBe("TreatyCaliberExceeded");
  });

  it("removes the allowance once a nation is exposed", () => {
    const exposed = { ...treaty, exposedNationIds: ["rus"] };
    const verdict = checkOrderAgainstTreaty(exposed, autocrat, designs.get("heavy")!, designs);
    expect(verdict.ok).toBe(false);
  });

  it("rejects an order past the tonnage quota", () => {
    const tight = { ...treaty, quotasKg: { gbr: 40_000_000 } };
    const verdict = checkOrderAgainstTreaty(tight, liberal, designs.get("legal")!, designs);
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.rejection._tag).toBe("TreatyQuotaExceeded");
  });
});

describe("arms treaty ratification", () => {
  it("cancels non-compliant builds with half the paid work refunded and keeps the rest", () => {
    const gbr = nation(
      "gbr",
      "liberal_democracy",
      [
        { id: "p-big", design: "heavy", paid: 1001 },
        { id: "p-ok", design: "legal", paid: 500 },
      ],
      ["huge"],
    );
    const plan = planRatification(rules, "1906-03", new Map([["gbr", gbr]]), designs);
    expect(plan.cancellations).toEqual([
      {
        nationId: "gbr",
        projectId: "p-big",
        designVersionId: "heavy",
        paidWork: 1001,
        refund: 500,
      },
    ]);
    expect(plan.treaty.quotasKg["gbr"]).toBe(Math.floor((70_000_000 * 11_000) / 10_000));
    expect(plan.treaty.expiresMonth).toBe("1916-03");
  });

  it("applies the quota floor to a nation with no treaty-class ships", () => {
    const plan = planRatification(
      rules,
      "1906-03",
      new Map([["aut", nation("aut", "autocratic")]]),
      designs,
    );
    expect(plan.treaty.quotasKg["aut"]).toBe(10_000_000);
  });
});

describe("arms treaty timing", () => {
  it("adds months across a year boundary and detects expiry", () => {
    expect(addTreatyMonths("1906-11", 3)).toBe("1907-02");
    const treaty = ratified([nation("gbr", "liberal_democracy")]);
    expect(treatyExpired(treaty, "1916-02")).toBe(false);
    expect(treatyExpired(treaty, "1916-03")).toBe(true);
  });

  it("gates the conference on year, tension, war and prior treaty", () => {
    const rel = (tension: number, relation = "neutral") =>
      [{ nationA: "a", nationB: "b", relation, tension, nap: false, since: "1880-01" }] as never;
    expect(conferenceEligible(rules, "1905-12", rel(5), [], undefined)).toBe(false);
    expect(conferenceEligible(rules, "1906-01", rel(5), [], undefined)).toBe(true);
    expect(conferenceEligible(rules, "1906-01", rel(2), [], undefined)).toBe(false);
    expect(conferenceEligible(rules, "1906-01", rel(9, "at_war"), [], undefined)).toBe(false);
    const war = [{ status: "ACTIVE" }] as never;
    expect(conferenceEligible(rules, "1906-01", rel(5), war, undefined)).toBe(false);
    const treaty = ratified([nation("gbr", "liberal_democracy")]);
    expect(conferenceEligible(rules, "1920-01", rel(5), [], treaty)).toBe(false);
    const expired = { ...treaty, status: "ENDED" as const, endReason: "EXPIRED" as const };
    expect(conferenceEligible(rules, "1920-01", rel(5), [], expired)).toBe(true);
    const warEnded = { ...expired, endReason: "WAR" as const };
    expect(conferenceEligible(rules, "1920-01", rel(5), [], warEnded)).toBe(false);
  });
});
