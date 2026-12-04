import { describe, expect, it, vi } from "vite-plus/test";
import { SafeInt } from "@bluewave/contracts";
import { CommandIdempotencyMap } from "@bluewave/commands";
import { RandomEngine } from "@bluewave/random";
import { AiPlanner } from "../src/aiPlanner";

const work = { totalWork: SafeInt(50) as SafeInt, completedWork: SafeInt(0) as SafeInt };

function snapshot(options: { tension: number; traits?: string[] }) {
  return {
    campaignId: "c1",
    turnNumber: SafeInt(10) as SafeInt,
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

function plan(snap: never, seed: string) {
  const lifecycle = { process: vi.fn(() => ({ type: "success" })) } as never;
  const result = new AiPlanner().generate(
    snap,
    new RandomEngine(seed),
    lifecycle,
    { nationId: "usa", type: "AI" } as never,
    new CommandIdempotencyMap(),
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

  it("is deterministic for identical inputs", () => {
    const a = plan(snapshot({ tension: 7, traits: ["kamikaze"] }), "same");
    const b = plan(snapshot({ tension: 7, traits: ["kamikaze"] }), "same");
    expect(a).toEqual(b);
  });
});
