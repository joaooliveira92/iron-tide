import { describe, expect, it } from "vite-plus/test";
import type { DiplomacyScreenProjection } from "../../../shared/diplomacy-contract.js";
import {
  diplomacyBeginPolicy,
  diplomacyDraftToCommand,
  diplomacyLoadSuccess,
  type DiplomacyScreenState,
} from "./diplomacy-screen-state.js";
import { describeDraft, DEFERRED_WAR_ITEMS } from "./diplomacy-presentation.js";
import {
  SUBMARINE_POLICY_BRIEFS,
  SUBMARINE_POLICY_ORDER,
} from "./submarine-policy-presentation.js";

function projection(): DiplomacyScreenProjection {
  return {
    playerNationId: "uk",
    knownNations: [{ nationId: "france", name: "France" }],
    relations: [],
    wars: [],
    blockades: [],
    areas: [],
    submarinePolicy: "PRIZE_RULES",
    revision: 3,
    month: { month: 1, year: 1880 },
  };
}

function loaded(): DiplomacyScreenState {
  return diplomacyLoadSuccess(projection());
}

describe("submarine warfare policy draft", () => {
  it("drafts a policy order that maps to the SetSubmarinePolicy command", () => {
    const next = diplomacyBeginPolicy(loaded(), "UNRESTRICTED");
    if (next.kind === "idle") throw new Error("expected loaded state");
    expect(next.draftCommand).toMatchObject({ kind: "SetSubmarinePolicy", policy: "UNRESTRICTED" });
    expect(next.draftCommand && diplomacyDraftToCommand(next.draftCommand)).toEqual({
      type: "SetSubmarinePolicy",
      policy: "UNRESTRICTED",
    });
  });

  it("ignores a policy order before the screen has loaded", () => {
    const idle: DiplomacyScreenState = { kind: "idle", revision: 0 };
    expect(diplomacyBeginPolicy(idle, "UNRESTRICTED")).toBe(idle);
  });

  it("describes the drafted order in plain words", () => {
    const next = diplomacyBeginPolicy(loaded(), "FLEET_SUPPORT");
    if (next.kind === "idle" || next.draftCommand === null) throw new Error("expected draft");
    expect(describeDraft(projection(), next.draftCommand)).toBe(
      `Submarine policy: ${SUBMARINE_POLICY_BRIEFS.FLEET_SUPPORT.label}`,
    );
  });
});

describe("submarine policy presentation", () => {
  it("covers every engine policy and states a tension cost only where there is one", () => {
    expect([...SUBMARINE_POLICY_ORDER]).toEqual(["PRIZE_RULES", "FLEET_SUPPORT", "UNRESTRICTED"]);
    expect(SUBMARINE_POLICY_BRIEFS.UNRESTRICTED.tensionCost).toMatch(/tension/i);
    expect(SUBMARINE_POLICY_BRIEFS.PRIZE_RULES.tensionCost).toMatch(/no tension/i);
    expect(SUBMARINE_POLICY_BRIEFS.FLEET_SUPPORT.tensionCost).toMatch(/no tension/i);
  });

  it("no longer lists the policy as awaiting an engine command", () => {
    expect(DEFERRED_WAR_ITEMS.map((item) => item.id)).not.toContain("submarine-policy");
  });
});
