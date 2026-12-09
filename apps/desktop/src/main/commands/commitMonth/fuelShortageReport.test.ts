import { SafeInt } from "@bluewave/contracts";
import { nationShortageBp, type FuelShortageRules, type Ship } from "@bluewave/campaign";
import type { DomainEventBody, DomainEventEnvelope } from "@bluewave/events";
import { describe, expect, it } from "vite-plus/test";
import { fuelShortageFromEvents, type FuelShortageReportInput } from "./fuelShortageReport.js";

const rules: FuelShortageRules = {
  oilAccessNationIds: [],
  baseBp: 100,
  perWarMonthBp: 25,
  maxNationBp: 4000,
  blockadeMultiplierBp: 30_000,
  referenceDisplacementKg: 20_000_000,
  mixedShareBp: 5000,
};

function envelope(body: DomainEventBody): DomainEventEnvelope {
  return {
    eventId: `evt-${body.kind}`,
    version: "1",
    aggregateType: "nation",
    aggregateId: "uk",
    eventType: body.kind,
    timestamp: "1880-03-01T00:00:00.000Z",
    body,
    sequenceNumber: SafeInt(1),
  };
}

function suffered(nationId: string, nationBp: number, blockaded = false) {
  return envelope({
    kind: "FuelShortageSuffered",
    nationId,
    month: "1880-03",
    warMonths: SafeInt(12),
    blockaded,
    nationBp: SafeInt(nationBp),
    affectedShipIds: ["ship-a"],
    cancelledMoveFleetIds: ["fleet-1"],
  });
}

function ship(id: string, designVersionId: string): Ship {
  return {
    id,
    name: id,
    classId: "c",
    nationId: "uk",
    locationAreaId: "lon",
    designVersionId,
    hitPoints: SafeInt(10),
    maxHitPoints: SafeInt(10),
    speed: SafeInt(1),
    firepower: SafeInt(1),
    armor: SafeInt(1),
    isUnderConstruction: false,
    constructionProgress: SafeInt(0),
    constructionTotalWork: SafeInt(0),
    readiness: "ACTIVE",
    crewQuality: SafeInt(100),
  };
}

function input(
  events: readonly DomainEventEnvelope[],
  over: Partial<FuelShortageReportInput> = {},
): FuelShortageReportInput {
  return {
    events,
    playerNationId: "uk",
    rules,
    fleets: [{ ships: [ship("ship-a", "d1")] }],
    designs: new Map([["d1", { fuelType: "OIL", normalizedDisplacementKg: SafeInt(10_000_000) }]]),
    shipName: (id) => (id === "ship-a" ? "HMS Alpha" : undefined),
    ...over,
  };
}

describe("fuelShortageFromEvents", () => {
  it("is absent when no shortage event exists", () => {
    expect(fuelShortageFromEvents(input([]))).toBeUndefined();
  });

  it("ignores another nation's shortage", () => {
    expect(fuelShortageFromEvents(input([suffered("france", 400)]))).toBeUndefined();
  });

  it("names the affected ships and keeps the cancelled moves", () => {
    const report = fuelShortageFromEvents(input([suffered("uk", 400)]));
    expect(report).toMatchObject({
      month: "1880-03",
      warMonths: 12,
      blockaded: false,
      nationBp: 400,
      affectedShips: [{ shipId: "ship-a", name: "HMS Alpha" }],
      cancelledMoveFleetIds: ["fleet-1"],
    });
  });

  it("falls back to the ship id when the name is unknown", () => {
    const report = fuelShortageFromEvents(
      input([suffered("uk", 400)], { shipName: () => undefined }),
    );
    expect(report?.affectedShips).toEqual([{ shipId: "ship-a", name: "ship-a" }]);
  });

  it("attaches an explanation that reproduces the event rate", () => {
    const bp = nationShortageBp(rules, 12, true);
    const report = fuelShortageFromEvents(input([suffered("uk", bp, true)]));
    expect(report?.explanation?.result).toBe(bp);
  });

  it("explains only the ships the shortage stopped", () => {
    const report = fuelShortageFromEvents(
      input([suffered("uk", 400)], {
        fleets: [{ ships: [ship("ship-a", "d1"), ship("ship-b", "d1"), ship("ship-c", "coal")] }],
        designs: new Map([
          ["d1", { fuelType: "OIL", normalizedDisplacementKg: SafeInt(10_000_000) }],
          ["coal", { fuelType: undefined, normalizedDisplacementKg: SafeInt(10_000_000) }],
        ]),
      }),
    );
    const shipRows = (report?.explanation?.children ?? [])
      .map((child) => child.formulaId)
      .filter((id) => id.startsWith("fuel_shortage.ship."));
    expect(shipRows).toEqual(["fuel_shortage.ship.ship-a"]);
  });

  it("explains a stopped ship once when it is listed before and after the month", () => {
    const report = fuelShortageFromEvents(
      input([suffered("uk", 400)], {
        fleets: [{ ships: [ship("ship-a", "d1")] }, { ships: [ship("ship-a", "d1")] }],
      }),
    );
    const shipRows = (report?.explanation?.children ?? [])
      .map((child) => child.formulaId)
      .filter((id) => id.startsWith("fuel_shortage.ship."));
    expect(shipRows).toEqual(["fuel_shortage.ship.ship-a"]);
  });

  it("falls back to the ship id when the name is empty", () => {
    const report = fuelShortageFromEvents(input([suffered("uk", 400)], { shipName: () => "" }));
    expect(report?.affectedShips).toEqual([{ shipId: "ship-a", name: "ship-a" }]);
  });

  it("omits the explanation when the rules no longer reproduce the event rate", () => {
    const report = fuelShortageFromEvents(input([suffered("uk", 7)]));
    expect(report).toBeDefined();
    expect(report?.explanation).toBeUndefined();
  });

  it("omits the explanation when no rules are loaded", () => {
    const report = fuelShortageFromEvents(input([suffered("uk", 400)], { rules: undefined }));
    expect(report?.explanation).toBeUndefined();
  });
});
