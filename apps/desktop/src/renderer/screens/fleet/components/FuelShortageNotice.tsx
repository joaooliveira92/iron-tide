import { memo } from "react";
import type { FleetDivisionView } from "../../../../shared/fleet-contract.js";
import type { MonthlyReportFuelShortage } from "../../../../shared/reports-contract.js";
import { FuelShortageExplanation } from "../../../components/shared/FuelShortageExplanation.js";
import { translate } from "../../../lib/strings.js";
import { percentOfBp } from "../trade/trade-model.js";
import { format } from "../station/fleet-station-state.js";

export const FuelShortageNotice = memo(function FuelShortageNotice({
  fuel,
  divisions,
}: {
  readonly fuel: MonthlyReportFuelShortage;
  readonly divisions: readonly FleetDivisionView[];
}) {
  const fleetNames = new Map(
    divisions.map((division) => [division.divisionId, division.fleetName]),
  );
  const shipNames = new Map(fuel.affectedShips.map((ship) => [ship.shipId, ship.name]));
  return (
    <section
      role="status"
      className="space-y-1 border-l-2 border-destructive pl-3 text-sm"
      data-testid="fleet-fuel-shortage"
    >
      <h4 className="font-medium">{translate("reports.fuel.title")}</h4>
      <p>
        {format("reports.fuel.line", {
          month: fuel.month,
          affected: fuel.affectedShips.length,
          warMonths: fuel.warMonths,
          percent: percentOfBp(fuel.nationBp),
        })}
        {fuel.blockaded ? ` ${translate("reports.fuel.blockaded")}` : ""}
      </p>
      <ul className="space-y-0.5">
        {fuel.cancelledMoveFleetIds.map((fleetId) => (
          <li key={fleetId} data-testid="fleet-fuel-cancelled">
            {format("fleet.fuel.cancelled", { fleet: fleetNames.get(fleetId) ?? fleetId })}
          </li>
        ))}
      </ul>
      {fuel.explanation === undefined ? null : (
        <FuelShortageExplanation
          tree={fuel.explanation}
          names={shipNames}
          testId="fleet-fuel-explanation"
        />
      )}
    </section>
  );
});
