import {
  LEGACY_FLEET_ATTEMPT_LIMIT,
  shipBuildingDataFromBundle,
  type CampaignState,
  type LegacyFleetReport,
} from "@bluewave/campaign";
import { CampaignCompiler } from "@bluewave/campaign/compiler";
import { sha256Hex } from "@bluewave/deterministic";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { CURRENT_COMPATIBILITY_VERSION } from "@bluewave/persistence";
import {
  buildShipBuildingContent,
  compileDesign,
  dockRecordFor,
  evaluateShipTypeAvailability,
  newConstructionDockEligibility,
  shipTypeForHullType,
  type DesignDraft,
} from "@bluewave/ship-design";
import { beforeAll, describe, expect, it } from "vite-plus/test";

import { compileProductionBundle } from "../src/production-pack.js";

export const SEED = "0123456789abcdef0123456789abcdef";
export const CORPUS_SEEDS = 100;
export const CORPUS_SHARDS = 4;
export const MONTH = "1880-01";
export const PLAYABLE = [
  "austria_hungary",
  "france",
  "germany",
  "italy",
  "japan",
  "qing",
  "russia",
  "spain",
  "uk",
  "usa",
] as const;

const { bundle, contentHash } = compileProductionBundle();
const shipBuildingData = shipBuildingDataFromBundle(bundle)!;
export const content = buildShipBuildingContent(shipBuildingData);

interface Compiled {
  readonly state: CampaignState;
  readonly report: LegacyFleetReport;
  readonly errors: readonly string[];
}

export function compile(legacyFleet?: { campaignSeed: string; scaleBp: number }): {
  readonly state: CampaignState | undefined;
  readonly report: LegacyFleetReport | undefined;
  readonly errors: readonly string[];
} {
  const collector = new DiagnosticCollector();
  const output = new CampaignCompiler().compile(
    {
      contentBundle: bundle,
      contentHash,
      rulesetVersion: "1.0",
      compatibilityVersion: CURRENT_COMPATIBILITY_VERSION,
      ...(legacyFleet === undefined ? {} : { legacyFleet }),
    },
    new AbortController().signal,
    collector,
  );
  return {
    state: output?.state,
    report: output?.legacyFleetReport,
    errors: collector.all.filter((d) => d.severity === "error").map((d) => d.message),
  };
}

export const seedFor = (index: number): string =>
  sha256Hex(`legacy-fleet-corpus-${String(index)}`).slice(0, 32);

export const generatedShips = (state: CampaignState, nationId: string) =>
  state.snapshot.nations
    .get(nationId)!
    .fleets.flatMap((f) => f.ships)
    .filter((s) => s.id.startsWith(`${nationId}_gen_`));

export function describeCorpusShard(shard: number): void {
  const perShard = CORPUS_SEEDS / CORPUS_SHARDS;
  const first = shard * perShard;
  const last = first + perShard;
  describe(`generated legacy fleet corpus (seeds ${String(first)}-${String(last - 1)} of ${String(CORPUS_SEEDS)})`, () => {
    const runs: { readonly index: number; readonly run: Compiled }[] = [];
    beforeAll(() => {
      for (let i = first; i < last; i++) {
        const { state, report, errors } = compile({ campaignSeed: seedFor(i), scaleBp: 10_000 });
        expect(errors, `seed ${String(i)}`).toEqual([]);
        runs.push({ index: i, run: { state: state!, report: report!, errors } });
      }
    }, 600_000);

    it.each(PLAYABLE)(
      "%s: terminates with legal, unlocked, dock-fitting, unique ships",
      (nationId) => {
        const profile = content.navalProfileFor(nationId, MONTH)!;
        const dock = dockRecordFor(profile);
        for (const { index, run } of runs) {
          const ships = generatedShips(run.state, nationId);
          const row = run.report.nations.find((n) => n.nationId === nationId)!;
          expect(row.generated, `seed ${String(index)}`).toBe(ships.length);
          expect(row.attempts).toBeLessThanOrEqual(
            (row.generated + row.skippedRoles.length + 8) * LEGACY_FLEET_ATTEMPT_LIMIT,
          );
          expect(row.maintenance).toBeLessThanOrEqual(row.maintenanceCeiling);
          const ids = new Set<string>();
          const names = new Set<string>();
          for (const ship of ships) {
            expect(ids.has(ship.id)).toBe(false);
            ids.add(ship.id);
            names.add(ship.name);
            const design = run.state.snapshot.designs.get(ship.designVersionId)!;
            expect(design).toBeDefined();
            expect(design.nationId).toBe(nationId);
            const draft: DesignDraft = JSON.parse(JSON.stringify(design.sourceDraft));
            const compiled = compileDesign(draft, content.environmentFor(MONTH, nationId).ctx);
            expect(compiled.valid).toBe(true);
            const shipType = shipTypeForHullType(design.hullType)!;
            expect(
              evaluateShipTypeAvailability(shipType, {
                month: MONTH,
                unlockedTechs: content.environmentFor(MONTH, nationId).ctx.unlockedTechs,
                capabilities: content.environmentFor(MONTH, nationId).ctx.capabilities,
              }).available,
            ).toBe(true);
            expect(
              newConstructionDockEligibility(dock, {
                lengthMm: 0,
                beamMm: 0,
                displacementKg: Number(design.normalizedDisplacementKg),
                heaviestKg: 0,
              }).eligible,
            ).toBe(true);
            expect(JSON.parse(JSON.stringify(ship))).toEqual(ship);
            expect(JSON.parse(JSON.stringify(design))).toEqual(design);
          }
          expect(names.size).toBe(ships.length);
        }
      },
    );

    it("keeps ship ids unique across every nation and seed", () => {
      for (const { run } of runs) {
        const all = [...run.state.snapshot.nations.values()].flatMap((n) =>
          n.fleets.flatMap((f) => f.ships.map((s) => s.id)),
        );
        expect(new Set(all).size).toBe(all.length);
      }
    });
  });
}
