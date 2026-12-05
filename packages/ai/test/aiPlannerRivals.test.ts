import { describe, expect, it, vi } from "vite-plus/test";
import { SafeInt } from "@bluewave/contracts";
import { CommandIdempotencyMap } from "@bluewave/commands";
import { CANONICAL_RESEARCH_FIELD_IDS } from "@bluewave/content-schema";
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
) {
  const lifecycle = { process: vi.fn(() => ({ type: "success" })) } as never;
  const result = new AiPlanner().generate(
    snap,
    engine,
    lifecycle,
    { nationId: "usa", type: "AI" } as never,
    new CommandIdempotencyMap(),
    allocation,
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

  it("funds ship projects for a ship-preferring trait without a rival", () => {
    for (let n = 0; n < 20; n++) {
      const { budget } = plan(snapshot({ tension: 0, traits: ["global_naval_power"] }), `g${n}`);
      expect(budget).toBe("b-ship");
    }
  });

  it("lets an explicit research allocation override trait and rival focus", () => {
    const allocation = Object.fromEntries(CANONICAL_RESEARCH_FIELD_IDS.map((field) => [field, 1]));
    const { research } = plan(
      snapshot({ tension: 7, traits: ["attention_to_detail"] }),
      "alloc",
      allocation,
    );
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

  it("is deterministic for identical inputs", () => {
    const a = plan(snapshot({ tension: 7, traits: ["kamikaze"] }), "same");
    const b = plan(snapshot({ tension: 7, traits: ["kamikaze"] }), "same");
    expect(a).toEqual(b);
  });
});
