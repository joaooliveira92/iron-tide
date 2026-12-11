import type { FleetDivisionView } from "../../shared/fleet-contract.js";
import type {
  MonthlyReportEntry,
  MonthlyReportFuelShortage,
} from "../../shared/reports-contract.js";

export function currentFuelShortage(
  reports: readonly Pick<MonthlyReportEntry, "fuelShortage">[],
  divisions: readonly FleetDivisionView[],
): MonthlyReportFuelShortage | undefined {
  const stillShort = divisions.some((division) =>
    division.ships.some((ship) => ship.conditions?.includes("FuelShortage") === true),
  );
  return stillShort ? reports[0]?.fuelShortage : undefined;
}
