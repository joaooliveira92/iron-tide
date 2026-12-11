import { describe, expect, it } from "vite-plus/test";
import type { FleetDivisionView } from "../../shared/fleet-contract.js";
import type {
  MonthlyReportEntry,
  MonthlyReportFuelShortage,
} from "../../shared/reports-contract.js";
import { currentFuelShortage } from "./fleetFuelShortage.js";

const fuel: MonthlyReportFuelShortage = {
  month: "1880-03",
  warMonths: 12,
  blockaded: true,
  nationBp: 1200,
  affectedShips: [{ shipId: "ship-a", name: "HMS Alpha" }],
  cancelledMoveFleetIds: ["fleet-1"],
};

const division = (conditions?: readonly "FuelShortage"[]): FleetDivisionView => ({
  divisionId: "fleet-1",
  fleetName: "Home Fleet",
  areaId: "area-1",
  ships: [
    {
      shipId: "ship-a",
      name: "HMS Alpha",
      designId: "d",
      status: "active",
      readiness: "ACTIVE",
      crewQuality: 50,
      ...(conditions === undefined ? {} : { conditions }),
    },
  ],
});

const entry = (fuelShortage?: MonthlyReportFuelShortage) =>
  ({ ...(fuelShortage === undefined ? {} : { fuelShortage }) }) as Pick<
    MonthlyReportEntry,
    "fuelShortage"
  >;

describe("currentFuelShortage", () => {
  it("returns the latest report's shortage while a ship still carries the condition", () => {
    expect(currentFuelShortage([entry(fuel)], [division(["FuelShortage"])])).toEqual(fuel);
  });

  it("is absent when no ship is currently short of fuel", () => {
    expect(currentFuelShortage([entry(fuel)], [division()])).toBeUndefined();
  });

  it("is absent when the latest report has no shortage, even if older ones do", () => {
    expect(
      currentFuelShortage([entry(), entry(fuel)], [division(["FuelShortage"])]),
    ).toBeUndefined();
  });

  it("is absent without reports", () => {
    expect(currentFuelShortage([], [division(["FuelShortage"])])).toBeUndefined();
  });
});
