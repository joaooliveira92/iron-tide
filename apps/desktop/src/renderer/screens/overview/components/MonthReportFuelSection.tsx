import type { ExplanationTree } from "@bluewave/events";
import type { MonthlyReportFuelShortage } from "../../../../shared/reports-contract.js";
import { translate } from "../../../lib/strings.js";
import { percentOfBp } from "../../fleet/trade/trade-model.js";
import { SummaryList, SummarySection } from "./summary/index.js";

const SHIP_PREFIX = "fuel_shortage.ship.";

function stageText(
  child: ExplanationTree,
  names: ReadonlyMap<string, string>,
): { readonly key: string; readonly text: string } {
  if (child.formulaId.startsWith(SHIP_PREFIX)) {
    const shipId = child.formulaId.slice(SHIP_PREFIX.length);
    return {
      key: child.formulaId,
      text: translate("reports.fuel.explain.ship", {
        ship: names.get(shipId) ?? shipId,
        result: Number(child.result),
      }),
    };
  }
  const stage = child.formulaId.slice("fuel_shortage.".length);
  return {
    key: child.formulaId,
    text: translate(`reports.fuel.explain.${stage}`, { ...child.inputs }),
  };
}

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
            <details data-testid="month-report-fuel-explanation">
              <summary className="cursor-pointer text-muted-foreground">
                {translate("reports.fuel.explain.summary")}
              </summary>
              <ul className="mt-0.5 space-y-0.5 pl-3">
                {(fuel.explanation.children ?? []).map((child) => {
                  const row = stageText(child, names);
                  return <li key={row.key}>{row.text}</li>;
                })}
              </ul>
            </details>
          </li>
        )}
      </SummaryList>
    </SummarySection>
  );
}
