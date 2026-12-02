import type { TradeProtectionRules } from "@bluewave/campaign";
import { describe, expect, it } from "vite-plus/test";
import { decideSubmarinePolicy } from "../src/submarinePostureBehaviour";

type Snapshot = Parameters<typeof decideSubmarinePolicy>[0];

const RULES: TradeProtectionRules = {
  fleetShareBp: 5000,
  resourcesPerRequiredShip: 100,
  contributingHullTypes: ["destroyer"],
  raiderHullTypes: ["protected_cruiser"],
  amcHullType: "armed_merchant_cruiser",
  amcMinSpeedUms: 4_115_552,
  raiderHitBp: 10_000,
  shortfallAmplifyBp: 5000,
  lossPerHitBp: 1000,
  pressureChanceBp: 10_000,
  pressureLossBp: 500,
  recoveryBpPerMonth: 200,
  revenueSensitivityBp: 5000,
  unrestThresholdBp: 1000,
  unrestCadenceMonths: 1,
  unrestStep: 1,
  submarineThreat: {
    hullType: "submarine",
    quotaPerBoatBp: 10_000,
    attackBp: 1000,
    lossPerHitBp: 500,
    blockadeReductionBp: 5000,
    unrestricted: { chanceMultiplierBp: 20_000, incidentBp: 2000, neutralEntryBp: 10_000 },
    fleetSupport: { chanceMultiplierBp: 0 },
    warshipAttack: {
      attackBp: 250,
      policyMultiplierBp: { FLEET_SUPPORT: 16_000, PRIZE_RULES: 10_000, UNRESTRICTED: 5000 },
      screenReductionBp: 7000,
      sunkBp: 1000,
      maxDamageBp: 4000,
      heavyHullTypes: ["battleship"],
      screenHullTypes: ["destroyer"],
    },
  },
};

function ship(id: string, design: string, stationAssignment?: string) {
  return {
    id,
    designVersionId: design,
    readiness: "ACTIVE",
    isUnderConstruction: false,
    stationAssignment,
  };
}

function escorts(count: number) {
  return Array.from({ length: count }, (_, i) => ship(`d${i}`, "dd", "TRADE_PROTECTION"));
}

interface WorldOptions {
  readonly ownSubs?: number;
  readonly enemyShips?: ReturnType<typeof ship>[];
  readonly enemyDestroyers?: number;
  readonly enemyResources?: number;
  readonly policy?: string;
  readonly relations?: { b: string; relation: string; tension: number }[];
  readonly wars?: unknown[];
}

function world(options: WorldOptions = {}): Snapshot {
  const ownShips = Array.from({ length: options.ownSubs ?? 1 }, (_, i) => ship(`s${i}`, "sub"));
  return {
    nations: new Map([
      [
        "FRA",
        {
          id: "FRA",
          baseResources: 0,
          submarinePolicy: options.policy,
          fleets: [{ id: "f", ships: ownShips }],
        },
      ],
      [
        "GBR",
        {
          id: "GBR",
          baseResources: options.enemyResources ?? 1000,
          fleets: [{ id: "g", ships: options.enemyShips ?? [ship("e1", "dd")] }],
        },
      ],
    ]),
    designs: new Map([
      ["dd", { hullType: "destroyer", normalizedSpeedUms: 1 }],
      ["bb", { hullType: "battleship", normalizedSpeedUms: 1 }],
      ["sub", { hullType: "submarine", normalizedSpeedUms: 1 }],
    ]),
    politics: {
      relations: (options.relations ?? []).map((r) => ({
        nationA: "FRA",
        nationB: r.b,
        relation: r.relation,
        tension: r.tension,
        nap: false,
        since: "1880-01",
      })),
      shells: {},
    },
  } as Snapshot;
}

const engaged = { engaged: true };

describe("decideSubmarinePolicy (#1192)", () => {
  it("goes unrestricted against an undefended enemy when no partner is near rupture", () => {
    const decision = decideSubmarinePolicy(
      world({ relations: [{ b: "ITA", relation: "neutral", tension: 2 }] }),
      "FRA",
      "GBR",
      RULES,
      engaged,
    );
    expect(decision.policy).toBe("UNRESTRICTED");
    expect(decision.reason).toBe("ENEMY_COMMERCE_EXPOSED");
    expect(decision.change).toBe(true);
  });

  it("keeps prize rules when a trade partner is already tense", () => {
    const decision = decideSubmarinePolicy(
      world({ relations: [{ b: "ITA", relation: "trade_agreement", tension: 6 }] }),
      "FRA",
      "GBR",
      RULES,
      engaged,
    );
    expect(decision.policy).toBe("PRIZE_RULES");
    expect(decision.reason).toBe("PARTNER_TENSION_TOO_HIGH");
    expect(decision.change).toBe(false);
  });

  it("tolerates a tense neutral until the neutral limit", () => {
    const calm = decideSubmarinePolicy(
      world({ relations: [{ b: "ITA", relation: "neutral", tension: 7 }] }),
      "FRA",
      "GBR",
      RULES,
      engaged,
    );
    const hot = decideSubmarinePolicy(
      world({ relations: [{ b: "ITA", relation: "neutral", tension: 8 }] }),
      "FRA",
      "GBR",
      RULES,
      engaged,
    );
    expect(calm.policy).toBe("UNRESTRICTED");
    expect(hot.policy).toBe("PRIZE_RULES");
  });

  it("ignores allied and at-war relations when weighing partner tension", () => {
    const decision = decideSubmarinePolicy(
      world({
        relations: [
          { b: "ITA", relation: "allied", tension: 9 },
          { b: "GBR", relation: "at_war", tension: 10 },
        ],
      }),
      "FRA",
      "GBR",
      RULES,
      engaged,
    );
    expect(decision.policy).toBe("UNRESTRICTED");
  });

  it("supports the fleet when the enemy commerce is covered and capital ships are afloat", () => {
    const decision = decideSubmarinePolicy(
      world({ enemyResources: 0, enemyShips: [...escorts(3), ship("e1", "bb")] }),
      "FRA",
      "GBR",
      RULES,
      engaged,
    );
    expect(decision.policy).toBe("FLEET_SUPPORT");
    expect(decision.reason).toBe("ENEMY_CAPITAL_SHIPS_AFLOAT");
  });

  it("falls back to prize rules when nothing favours another posture", () => {
    const decision = decideSubmarinePolicy(
      world({ enemyResources: 0, enemyShips: escorts(2) }),
      "FRA",
      "GBR",
      RULES,
      engaged,
    );
    expect(decision.policy).toBe("PRIZE_RULES");
    expect(decision.reason).toBe("DEFAULT_PRIZE_RULES");
  });

  it("reverts to prize rules at peace and reports the change", () => {
    const decision = decideSubmarinePolicy(world({ policy: "UNRESTRICTED" }), "FRA", "GBR", RULES, {
      engaged: false,
    });
    expect(decision.policy).toBe("PRIZE_RULES");
    expect(decision.reason).toBe("NOT_AT_WAR");
    expect(decision.change).toBe(true);
  });

  it("issues nothing without an operational submarine or without threat rules", () => {
    const none = decideSubmarinePolicy(world({ ownSubs: 0 }), "FRA", "GBR", RULES, engaged);
    expect(none.reason).toBe("NO_SUBMARINES");
    expect(none.change).toBe(false);
    const { submarineThreat: _omit, ...bare } = RULES;
    const norules = decideSubmarinePolicy(world(), "FRA", "GBR", bare, engaged);
    expect(norules.reason).toBe("NO_SUBMARINE_RULES");
    expect(norules.change).toBe(false);
  });

  it("keeps the current policy when the chosen policy's block is not authored", () => {
    const threat = RULES.submarineThreat!;
    const { unrestricted: _u, ...noUnrestricted } = threat;
    const exposed = decideSubmarinePolicy(
      world(),
      "FRA",
      "GBR",
      { ...RULES, submarineThreat: noUnrestricted },
      engaged,
    );
    expect(exposed.policy).toBe("PRIZE_RULES");
    expect(exposed.reason).toBe("POLICY_NOT_AUTHORED");
    expect(exposed.change).toBe(false);
    const { fleetSupport: _f, ...noFleetSupport } = threat;
    const covered = decideSubmarinePolicy(
      world({ enemyResources: 0, enemyShips: [...escorts(3), ship("e1", "bb")] }),
      "FRA",
      "GBR",
      { ...RULES, submarineThreat: noFleetSupport },
      engaged,
    );
    expect(covered.reason).toBe("POLICY_NOT_AUTHORED");
    expect(covered.change).toBe(false);
  });

  it("does not repeat the current policy", () => {
    const decision = decideSubmarinePolicy(
      world({ policy: "UNRESTRICTED" }),
      "FRA",
      "GBR",
      RULES,
      engaged,
    );
    expect(decision.policy).toBe("UNRESTRICTED");
    expect(decision.change).toBe(false);
  });

  it("explains the verdict through a tree of its inputs", () => {
    const decision = decideSubmarinePolicy(
      world({ relations: [{ b: "ITA", relation: "trade_agreement", tension: 3 }] }),
      "FRA",
      "GBR",
      RULES,
      engaged,
    );
    expect(decision.tree.formulaId).toBe("ai_submarine_posture");
    expect(decision.tree.inputs["policy"]).toBe("UNRESTRICTED");
    expect(decision.tree.inputs["reason"]).toBe("ENEMY_COMMERCE_EXPOSED");
    const ids = (decision.tree.children ?? []).map((c) => c.formulaId);
    expect(ids).toEqual([
      "ai_submarine_posture.war_state",
      "ai_submarine_posture.submarines",
      "ai_submarine_posture.enemy_exposure",
      "ai_submarine_posture.partner_risk",
    ]);
  });

  it("is deterministic across repeated evaluation", () => {
    const snapshot = world({ relations: [{ b: "ITA", relation: "neutral", tension: 4 }] });
    const a = decideSubmarinePolicy(snapshot, "FRA", "GBR", RULES, engaged);
    const b = decideSubmarinePolicy(snapshot, "FRA", "GBR", RULES, engaged);
    expect(b).toEqual(a);
  });
});
