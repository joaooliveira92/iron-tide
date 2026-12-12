import { legacyFleetBaseCount, type CampaignState } from "@bluewave/campaign";
import { canonicalSerialize, sha256Hex } from "@bluewave/deterministic";
import { describe, expect, it } from "vite-plus/test";

import { compile, generatedShips, SEED, seedFor } from "./legacy-fleet-corpus.helper.js";

const GOLDEN_SEEDS = ["uk", "austria_hungary", "russia", "spain", "qing"] as const;
const GOLDEN_DIGESTS: Readonly<Record<(typeof GOLDEN_SEEDS)[number], string>> = {
  uk: "7aedb39c73a2b683141c244eaecb8e747103e960fd31d69ec4734e97ff782650",
  austria_hungary: "60c6cf52100fc594a44dc44600d49075df4ff18a09aa4dd0ede6c7e4afda23a6",
  russia: "0b4422e10f62b18ff85807f4d4f6476c94435f7fc3664c142a7e2d7da98c960f",
  spain: "4d026063a7eef11eb9f8a9b1f4be99c1d3f165803906251e9faa8ed17bb41c9a",
  qing: "4025a87d379e86a8e61d3be54aba52c2595c22122adccad48e3d9926570d9a85",
};

describe("generated legacy fleet (compiler)", () => {
  it("leaves the compiled campaign untouched without a legacyFleet input", () => {
    const { state, report } = compile();
    expect(report).toBeUndefined();
    expect(state).toBeDefined();
    expect(compile().state!.rawHash).toBe(state!.rawHash);
  });

  it("adds generated ships with generated designs for the uk and reports them", () => {
    const historical = compile().state!;
    const { state, report, errors } = compile({ campaignSeed: SEED, scaleBp: 10_000 });
    expect(errors).toEqual([]);
    const ships = (n: string, s: CampaignState) =>
      s.snapshot.nations.get(n)!.fleets.flatMap((f) => f.ships);
    expect(ships("uk", state!).length).toBeGreaterThan(ships("uk", historical).length);
    const generated = generatedShips(state!, "uk");
    expect(generated.length).toBeGreaterThan(0);
    for (const ship of generated)
      expect(state!.snapshot.designs.has(ship.designVersionId)).toBe(true);
    const row = report!.nations.find((n) => n.nationId === "uk")!;
    expect(row.generated).toBe(generated.length);
    expect(row.baseCount).toBe(legacyFleetBaseCount(10_000));
    expect(state!.rawHash).not.toBe(historical.rawHash);
  });

  it("is a pure function of the campaign seed", () => {
    const a = compile({ campaignSeed: SEED, scaleBp: 10_000 }).state!;
    const b = compile({ campaignSeed: SEED, scaleBp: 10_000 }).state!;
    const c = compile({ campaignSeed: seedFor(1), scaleBp: 10_000 }).state!;
    expect(a.rawHash).toBe(b.rawHash);
    expect(a.rawHash).not.toBe(c.rawHash);
  });

  it("scales the target fleet with the fleet-size setting", () => {
    const small = compile({ campaignSeed: SEED, scaleBp: 7_500 }).report!;
    const large = compile({ campaignSeed: SEED, scaleBp: 15_000 }).report!;
    const total = (r: NonNullable<typeof small>) =>
      r.nations.reduce((sum, n) => sum + n.generated, 0);
    expect(total(large)).toBeGreaterThan(total(small));
  });
});

describe("generated legacy fleet golden digests", () => {
  it.each(GOLDEN_SEEDS)("%s: golden seed digest is stable", (nationId) => {
    const { state } = compile({ campaignSeed: SEED, scaleBp: 10_000 });
    const ships = generatedShips(state!, nationId);
    const digest = sha256Hex(
      canonicalSerialize({
        ships,
        designs: ships.map((s) => {
          const d = state!.snapshot.designs.get(s.designVersionId)!;
          return { id: d.designVersionId, hash: d.compiledHash, cost: d.constructionCostUnits };
        }),
      }),
    );
    expect(digest).toBe(GOLDEN_DIGESTS[nationId]);
  });
});
