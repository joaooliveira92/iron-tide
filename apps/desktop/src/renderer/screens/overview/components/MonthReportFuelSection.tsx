import type { MonthlyReportFuelShortage } from "../../../../shared/reports-contract.js";
import { FuelShortageExplanation } from "../../../components/shared/FuelShortageExplanation.js";
import { translate } from "../../../lib/strings.js";
import { percentOfBp } from "../../fleet/trade/trade-model.js";
import { SummaryList, SummarySection } from "./summary/index.js";

export function MonthReportFuelSection({ fuel }: { readonly fuel: MonthlyReportFuelShortage }) {
  const names = new Map(fuel.affectedShips.map((ship) => [ship.shipId, ship.name]));
  const cancelled = fuel.cancelledMoveFleetIds.length;
  return (
    <SummarySection
      variant="report"
      ariaLabel={translate("reports.fuel.title")}
      className="space-y-1"
      title={translate("reports.fuel.title")}
    >
      <SummaryList variant="report" ariaLabel={translate("reports.fuel.title")}>
        <li className="text-destructive" data-testid="month-report-fuel-shortage">
          {translate("reports.fuel.line", {
            month: fuel.month,
            affected: fuel.affectedShips.length,
            warMonths: fuel.warMonths,
            percent: percentOfBp(fuel.nationBp),
          })}
          {fuel.blockaded ? ` ${translate("reports.fuel.blockaded")}` : ""}
        </li>
        {fuel.affectedShips.map((ship) => (
          <li key={ship.shipId} data-testid="month-report-fuel-ship">
            {translate("reports.fuel.ship", { ship: ship.name })}
          </li>
        ))}
        {cancelled === 0 ? null : (
          <li data-testid="month-report-fuel-cancelled">
            {cancelled === 1
              ? translate("reports.fuel.cancelled.one")
              : translate("reports.fuel.cancelled.many", { n: cancelled })}
          </li>
        )}
        {fuel.explanation === undefined ? null : (
          <li>
            <FuelShortageExplanation
              tree={fuel.explanation}
              names={names}
              testId="month-report-fuel-explanation"
            />
          </li>
        )}
      </SummaryList>
    </SummarySection>
  );
}
