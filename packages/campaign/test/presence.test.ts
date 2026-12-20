import { resolve } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import type { ContentPack } from "@bluewave/content-schema";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { buildNationStates } from "../src/nationCompilation.js";
import { buildWorldState } from "../src/worldCompilation.js";
import { stationAreaIds } from "../src/presence.js";
import { FIXTURE_PRESTIGE_RULES } from "@bluewave/test-support";
import { STUB_REGIME, STUB_TRAITS } from "./stub-regime.js";
import { readAuthoredFile } from "@bluewave/test-support";

const CONTENT = resolve(import.meta.dirname, "../../../content/production/1880");
const load = (file: string): Record<string, unknown>[] =>
  readAuthoredFile(resolve(CONTENT, file)) as Record<string, unknown>[];

type PossessionRow = { id: string; nationId: string; areaId: string };
const loadPossessions = (): PossessionRow[] =>
  load("possessions.ts").map((p) => ({
    id: String(p["id"]),
    nationId: String(p["nationId"]),
    areaId: String(p["areaId"]),
  }));

const poss = (id: string, nationId: string, areaId: string) => ({ id, nationId, areaId });
const START = { startYear: 1880, startMonth: 1 } as const;

describe("stationAreaIds", () => {
  const possessions = [
    poss("p3", "uk", "med_malta"),
    poss("p1", "uk", "eng_home_coast"),
    poss("p2", "uk", "med_malta"),
    poss("p4", "france", "fra_chan_coast"),
  ];

  it("lists the distinct possession areas of the nation ordered by area id", () => {
    expect(stationAreaIds(possessions, "uk")).toEqual(["eng_home_coast", "med_malta"]);
  });

  it("is empty for a nation that owns nothing", () => {
    expect(stationAreaIds(possessions, "japan")).toEqual([]);
  });

  it("changes when a possession changes hands", () => {
    const ceded = possessions.map((p) => (p.id === "p3" ? { ...p, nationId: "france" } : p));
    expect(stationAreaIds(ceded, "uk")).toEqual(["eng_home_coast", "med_malta"]);
    const both = ceded.map((p) => (p.id === "p2" ? { ...p, nationId: "france" } : p));
    expect(stationAreaIds(both, "uk")).toEqual(["eng_home_coast"]);
    expect(stationAreaIds(both, "france")).toEqual(["fra_chan_coast", "med_malta"]);
  });
});

describe("buildWorldState possessions", () => {
  it("carries the pack possessions ordered by id", () => {
    const pack = { areas: [], possessions: loadPossessions() };
    const world = buildWorldState(pack, START);
    const ids = (world.possessions ?? []).map((p) => p.id);
    expect(ids).toHaveLength(loadPossessions().length);
    expect(ids).toEqual([...ids].sort());
  });

  it("gives every production nation its distinct possession areas as presence areas", () => {
    const possessions = loadPossessions();
    const world = buildWorldState({ areas: [], possessions }, START);
    for (const nation of load("countries.ts")) {
      const id = nation["id"] as string;
      const expected = [
        ...new Set(possessions.filter((p) => p.nationId === id).map((p) => p.areaId)),
      ].sort();
      expect(stationAreaIds(world.possessions ?? [], id)).toEqual(expected);
    }
  });
});

describe("buildWorldState area cession cost", () => {
  it("carries an authored cession cost and leaves unpriced areas without the key", () => {
    const world = buildWorldState(
      {
        areas: [
          { id: "a", name: "A", type: "coastal", controller: "uk", cessionCost: 6 },
          { id: "b", name: "B", type: "coastal", controller: "uk" },
        ],
      },
      START,
    );
    expect(world.areas[0]).toEqual({
      id: "a",
      name: "A",
      type: "coastal",
      controller: "uk",
      cessionCost: 6,
    });
    expect(Object.keys(world.areas[1]!)).not.toContain("cessionCost");
  });
});

describe("buildNationStates home area", () => {
  it("carries the authored home area onto the nation state", () => {
    const pack = {
      nations: [
        {
          id: "uk",
          name: "uk",
          tag: "GBR",
          isPlayable: true,
          prestige: 20,
          traits: STUB_TRAITS,
          regime: STUB_REGIME,
          homeArea: "eng_home_coast",
        },
      ],
    } as ContentPack;
    const economies = [{ nationId: "uk", treasury: 10, income: 10, expenses: 1 }];
    const states = buildNationStates(
      pack,
      [],
      economies,
      [],
      [],
      [],
      [{ id: "off_uk_1", nationId: "uk", name: "Test", rank: "CAPTAIN", skill: 50 }],
      "test",
      "1880-01",
      FIXTURE_PRESTIGE_RULES,
      new DiagnosticCollector(),
    );
    expect(states?.get("uk")?.homeAreaId).toBe("eng_home_coast");
  });
});
