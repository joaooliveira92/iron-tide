import { describe, expect, it, vi } from "vite-plus/test";
import { SafeInt } from "@bluewave/contracts";
import { CommandIdempotencyMap } from "@bluewave/commands";
import { type AiPostureRules, CANONICAL_RESEARCH_FIELD_IDS } from "@bluewave/content-schema";
import { POSTURE_RULES } from "./postureRules";
import { RandomEngine } from "@bluewave/random";
import { AiPlanner } from "../src/aiPlanner";

const work = { totalWork: SafeInt(50) as SafeInt, completedWork: SafeInt(0) as SafeInt };

function snapshot(options: { tension: number; traits?: string[] }) {
  return {
    campaignId: "c1",
    turnNumber: SafeInt(10) as SafeInt,
    world: { areas: [], routes: [], ports: [] },
    politics: {
      relations: [
        {
          nationA: "usa",
          nationB: "ger",
          relation: "neutral",
          tension: options.tension,
          nap: false,
        },
      ],
      shells: {},
    },
    nations: new Map([
      [
        "usa",
        {
          traits: options.traits ?? [],
          treasury: SafeInt(100) as SafeInt,
          constructionProjects: [
            { id: "a-yard", type: "building", status: "ACTIVE", ...work },
            { id: "b-ship", type: "ship", status: "ACTIVE", ...work },
            { id: "c-yard", type: "building", status: "ACTIVE", ...work },
          ],
        },
      ],
    ]),
  } as never;
}

class CountingEngine extends RandomEngine {
  draws = 0;

  override stream(domain: string) {
    const inner = super.stream(domain);
    return {
      id: inner.id,
      next: () => {
        this.draws++;
        return inner.next();
      },
    };
  }
}

function plan(
  snap: never,
  seed: string,
  allocation?: Readonly<Record<string, number>>,
  engine: RandomEngine = new RandomEngine(seed),
  rules: AiPostureRules | null = POSTURE_RULES,
  rejectedKinds: readonly ("budget" | "research")[] = [],
) {
  const lifecycle = {
    process: vi.fn((envelope: { body: { projectId?: string } }) =>
      rejectedKinds.includes(envelope.body.projectId === undefined ? "research" : "budget")
        ? { type: "rejected" }
        : { type: "success" },
    ),
  } as never;
  const result = new AiPlanner().generate(
    snap,
    engine,
    lifecycle,
    { nationId: "usa", type: "AI" } as never,
    new CommandIdempotencyMap(),
    allocation,
    undefined,
    rules ?? undefined,
  );
  const bodies = result.envelopes.map(
    (e) =>
      e.body as {
        projectId?: string;
        type?: string;
        fieldPriorities?: Record<string, number>;
      },
  );
  return {
    explanations: result.explanations ?? [],
    budget: bodies.find((b) => b.projectId !== undefined)?.projectId,
    research: bodies.find((b) => b.type === "SetResearchPriority")?.fieldPriorities,
  };
}

describe("AiPlanner rivals and traits", () => {
  it("funds ship projects and researches gunnery when a rival is at high tension", () => {
    for (let n = 0; n < 20; n++) {
      const { budget, research } = plan(snapshot({ tension: 7 }), `seed-${n}`);
      expect(budget).toBe("b-ship");
      expect(research?.["GUNNERY"]).toBe(4);
      expect(research?.["FIRE_CONTROL"]).toBe(4);
      expect(research?.["TORPEDOES"]).toBe(4);
    }
  });

  it("keeps the uniform choice for a calm nation without traits", () => {
    const budgeted = new Set<unknown>();
    for (let n = 0; n < 60; n++) budgeted.add(plan(snapshot({ tension: 0 }), `seed-${n}`).budget);
    expect(budgeted.size).toBeGreaterThan(1);
  });

  it("weights research by trait even without a rival", () => {
    for (let n = 0; n < 20; n++) {
      const { research } = plan(snapshot({ tension: 0, traits: ["attention_to_detail"] }), `s${n}`);
      expect(research?.["DAMAGE_CONTROL"]).toBe(4);
    }
  });

  it("funds ship projects for a ship-preferring trait without a rival", () => {
    for (let n = 0; n < 20; n++) {
      const { budget } = plan(snapshot({ tension: 0, traits: ["global_naval_power"] }), `g${n}`);
      expect(budget).toBe("b-ship");
    }
  });

  it("applies trait and rival focus on top of a complete research allocation", () => {
    const allocation = Object.fromEntries(CANONICAL_RESEARCH_FIELD_IDS.map((field) => [field, 1]));
    const { research, explanations } = plan(
      snapshot({ tension: 7, traits: ["attention_to_detail"] }),
      "alloc",
      allocation,
    );
    const focused = new Set(["GUNNERY", "FIRE_CONTROL", "TORPEDOES", "DAMAGE_CONTROL"]);
    for (const field of CANONICAL_RESEARCH_FIELD_IDS) {
      expect(research?.[field]).toBe(focused.has(field) ? 4 : 1);
    }
    expect(explanations.some((t) => t.formulaId === "ai.research_choice")).toBe(true);
  });

  it("keeps a complete research allocation untouched when no focus applies", () => {
    const allocation = Object.fromEntries(CANONICAL_RESEARCH_FIELD_IDS.map((field) => [field, 2]));
    const { research } = plan(snapshot({ tension: 0 }), "alloc", allocation);
    expect(research).toEqual(allocation);
  });

  it("consumes the same number of draws with or without traits and rivals", () => {
    const plain = new CountingEngine("draws");
    const focused = new CountingEngine("draws");
    plan(snapshot({ tension: 0 }), "draws", undefined, plain);
    plan(
      snapshot({ tension: 7, traits: ["global_naval_power", "kamikaze"] }),
      "draws",
      undefined,
      focused,
    );
    expect(plain.draws).toBeGreaterThan(0);
    expect(focused.draws).toBe(plain.draws);
  });

  it("reads the tension floor and rival fields from the rules", () => {
    const tuned: AiPostureRules = {
      ...POSTURE_RULES,
      rivalTensionFloor: 8,
      rivalResearchFields: ["MACHINERY"],
    };
    const budgets = new Set<unknown>();
    for (let n = 0; n < 60; n++) {
      budgets.add(plan(snapshot({ tension: 7 }), `f${n}`, undefined, undefined, tuned).budget);
    }
    expect(budgets.size).toBeGreaterThan(1);
    for (let n = 0; n < 10; n++) {
      const hot = plan(snapshot({ tension: 8 }), `h${n}`, undefined, undefined, tuned);
      expect(hot.budget).toBe("b-ship");
      expect(hot.research?.["MACHINERY"]).toBe(4);
    }
  });

  it("plans neutrally without an aiPosture section", () => {
    const budgets = new Set<unknown>();
    for (let n = 0; n < 60; n++) {
      budgets.add(plan(snapshot({ tension: 9 }), `n${n}`, undefined, undefined, null).budget);
    }
    expect(budgets.size).toBeGreaterThan(1);
    expect(plan(snapshot({ tension: 9 }), "n", undefined, undefined, null).explanations).toEqual(
      [],
    );
  });

  it("explains the budget and research choice", () => {
    const { explanations, budget } = plan(
      snapshot({ tension: 7, traits: ["global_naval_power"] }),
      "why",
    );
    const budgetTree = explanations.find((t) => t.formulaId === "ai.budget_choice");
    const researchTree = explanations.find((t) => t.formulaId === "ai.research_choice");
    expect(budgetTree?.inputs).toMatchObject({
      nationId: "usa",
      rivalId: "ger",
      projectId: budget,
      shipTraits: "global_naval_power",
      rivalTensionFloor: 5,
    });
    expect(budgetTree?.intermediate).toEqual({ legalProjects: 3, candidateProjects: 1 });
    expect(researchTree?.inputs).toMatchObject({ rivalId: "ger", traits: "global_naval_power" });
    expect(String(researchTree?.inputs["highFields"])).toContain("GUNNERY");
  });

  it("keeps no budget explanation when the budget command is rejected", () => {
    const { explanations, budget, research } = plan(
      snapshot({ tension: 7, traits: ["global_naval_power"] }),
      "why",
      undefined,
      undefined,
      POSTURE_RULES,
      ["budget"],
    );
    expect(budget).toBeDefined();
    expect(research).toBeDefined();
    expect(explanations.map((t) => t.formulaId)).toEqual(["ai.research_choice"]);
  });

  it("keeps no research explanation when the research command is rejected", () => {
    const { explanations } = plan(
      snapshot({ tension: 7, traits: ["global_naval_power"] }),
      "why",
      undefined,
      undefined,
      POSTURE_RULES,
      ["research"],
    );
    expect(explanations.map((t) => t.formulaId)).toEqual(["ai.budget_choice"]);
  });

  it("keeps no explanation when every command is rejected", () => {
    const result = plan(snapshot({ tension: 7 }), "why", undefined, undefined, POSTURE_RULES, [
      "budget",
      "research",
    ]);
    expect(result.explanations).toEqual([]);
  });

  it("is deterministic for identical inputs", () => {
    const a = plan(snapshot({ tension: 7, traits: ["kamikaze"] }), "same");
    const b = plan(snapshot({ tension: 7, traits: ["kamikaze"] }), "same");
    expect(a).toEqual(b);
  });
});
