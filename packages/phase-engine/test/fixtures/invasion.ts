import type { CampaignSnapshot, Ship } from "@bluewave/campaign";
import type { CommandBody } from "@bluewave/commands";
import type { InvasionRules } from "@bluewave/content-schema";
import { SafeInt } from "@bluewave/contracts";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { MonthExecutor } from "../../src/index.js";
import { tradeEnvelope, tradeShip, tradeSnapshot } from "./trade-protection.js";

export const INVASION_RULES: InvasionRules = {
  sectionVersion: 1,
  routeDistanceUnit: "km",
  defaultRangeNm: 1000,
  modifiers: {
    amphibiousPerTechBp: 500,
    globalNavalPowerBp: 2500,
    surpriseAttackBp: 1500,
    surpriseAttackWindowMonths: 12,
    blockadeReductionBp: 3000,
  },
  homeAreaProtected: true,
  launch: {
    baseBp: 10_000,
    marginSlopeBp: 6000,
    amphibiousPerTechBp: 300,
    maxBp: 10_000,
    hullWeightBp: { destroyer: 10_000 },
    defaultHullWeightBp: 5000,
  },
  surprise: {
    baseChanceBp: 10_000,
    repeatWarDiscountBp: 2500,
    eraEndYear: 1925,
    surprisedCrewBp: 6000,
    strikeHullTypes: ["destroyer"],
  },
  provenance: {
    sourceStatus: "BALANCE_TARGET",
    confidence: "LOW",
    kind: "balance_adjustment",
    sources: [],
    note: "fixture",
  },
};

export interface InvasionScenario {
  readonly fraShips?: number;
  readonly gbrFirepower?: number;
  readonly fraFirepower?: number;
  readonly fraLaidUp?: boolean;
  readonly gbrTraits?: readonly string[];
  readonly declared?: boolean;
  readonly startYear?: number;
  readonly priorWars?: number;
}

export function invasionScenario(opts: InvasionScenario = {}): CampaignSnapshot {
  const power = SafeInt(opts.gbrFirepower ?? 100);
  const gbr = [
    tradeShip("g1", "d-dd", { locationAreaId: "sea_a", firepower: power }),
    tradeShip("g2", "d-dd", { locationAreaId: "sea_a", firepower: power }),
  ];
  const fra: Ship[] = Array.from({ length: opts.fraShips ?? 1 }, (_, i) =>
    tradeShip(
      `f${String(i + 1)}`,
      "d-dd",
      { locationAreaId: "fra_colony", firepower: SafeInt(opts.fraFirepower ?? 10) },
      "FRA",
    ),
  );
  if (opts.fraLaidUp === true && fra[0] !== undefined) fra[0] = { ...fra[0], readiness: "RESERVE" };
  const base = tradeSnapshot({ gbrShips: gbr, frashipsRaiders: fra });
  const nations = new Map(base.nations);
  nations.set("FRA", { ...nations.get("FRA")!, homeAreaId: "fra_home" });
  if (opts.gbrTraits !== undefined)
    nations.set("GBR", {
      ...nations.get("GBR")!,
      traits: [...opts.gbrTraits] as never,
    });
  const ended = Array.from({ length: opts.priorWars ?? 0 }, (_, i) => ({
    id: `old${String(i)}`,
    attackerSideId: "a",
    defenderSideId: "d",
    attackerSideMembers: ["GBR"],
    defenderSideMembers: ["FRA"],
    attackerWarScore: 0,
    defenderWarScore: 0,
    attackerId: "GBR",
    defenderId: "FRA",
    startDate: "1870-01",
    endDate: "1871-01",
    status: "ENDED" as const,
  }));
  return {
    ...base,
    startYear: opts.startYear ?? base.startYear,
    nations,
    world: {
      areas: [
        { id: "gbr_home", name: "GBR", type: "coastal", controller: "GBR" },
        { id: "sea_a", name: "A", type: "sea" },
        { id: "fra_colony", name: "Colony", type: "coastal", controller: "FRA" },
        { id: "fra_home", name: "France", type: "coastal", controller: "FRA" },
      ],
      routes: [
        { id: "r1", from: "gbr_home", to: "sea_a", type: "sea", distance: SafeInt(500) },
        { id: "r2", from: "sea_a", to: "fra_colony", type: "sea", distance: SafeInt(500) },
        { id: "r3", from: "sea_a", to: "fra_home", type: "sea", distance: SafeInt(10) },
      ],
      ports: [
        { id: "p1", name: "Portsmouth", areaId: "gbr_home", nationId: "GBR", level: SafeInt(1) },
      ],
      possessions: [
        { id: "poss_gbr", nationId: "GBR", areaId: "gbr_home" },
        { id: "poss_fra_colony", nationId: "FRA", areaId: "fra_colony" },
        { id: "poss_fra_home", nationId: "FRA", areaId: "fra_home" },
      ],
    },
    wars: {
      ...base.wars,
      wars: [
        ...ended,
        ...base.wars.wars.map((war) => ({
          ...war,
          attackerId: "GBR",
          defenderId: "FRA",
          attackerSideMembers: ["GBR"],
          defenderSideMembers: ["FRA"],
          startDate:
            opts.declared === true ? `${String(opts.startYear ?? 1880)}-06` : war.startDate,
          status: opts.declared === true ? ("DECLARED_NOT_ACTIVE" as const) : war.status,
        })),
      ],
    },
  };
}

export const selectColony = {
  type: "SelectInvasionTarget",
  nationId: "GBR",
  warId: "w1",
  areaId: "fra_colony",
} as CommandBody;

export function runInvasion(
  from: CampaignSnapshot,
  commands: CommandBody[],
  rules: InvasionRules = INVASION_RULES,
  seed = "invasion-seed",
) {
  const collector = new DiagnosticCollector();
  const result = new MonthExecutor().execute(
    from,
    commands.map((body) => tradeEnvelope(body, from)),
    seed,
    collector,
    undefined,
    { playerNationId: "GBR", invasion: rules },
  );
  return Object.assign(result, { collector });
}
