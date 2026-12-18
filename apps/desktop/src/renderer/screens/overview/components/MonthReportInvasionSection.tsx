import type { MonthlyReportInvasion } from "../../../../shared/reports-contract.js";
import { campaignNationLabel } from "../../../content/presentationContent.js";
import { hasAuthoredMessage, translate } from "../../../lib/strings.js";
import { SummaryList, SummarySection } from "./summary/index.js";

function outcomeLabel(outcome: string): string {
  const key = `reports.invasion.outcome.${outcome}`;
  return hasAuthoredMessage(key) ? translate(key) : outcome;
}

export function MonthReportInvasionSection({
  invasions,
}: {
  readonly invasions: readonly MonthlyReportInvasion[];
}) {
  return (
    <SummarySection
      variant="report"
      ariaLabel={translate("reports.invasion.title")}
      className="space-y-1"
      title={translate("reports.invasion.title")}
    >
      <SummaryList variant="report" ariaLabel={translate("reports.invasion.title")}>
        {invasions.map((entry, index) => (
          <li key={`${entry.warId}-${index}`} data-testid="month-report-invasion">
            {translate("reports.invasion.line", {
              invader: campaignNationLabel(entry.invaderId),
              defender: campaignNationLabel(entry.defenderId),
              area: entry.areaId,
              outcome: outcomeLabel(entry.outcome),
            })}{" "}
            {translate("reports.invasion.detail", {
              margin: String(Math.round(entry.marginBp / 100)),
              odds: String(Math.round(entry.probabilityBp / 100)),
            })}
            {entry.explanation === undefined ? null : (
              <details data-testid="month-report-invasion-explanation">
                <summary className="cursor-pointer text-muted-foreground">
                  {translate("reports.invasion.explain.summary")}
                </summary>
                <ul className="mt-0.5 space-y-0.5 pl-3">
                  {(entry.explanation.children ?? []).map((child) => (
                    <li key={child.formulaId}>
                      {translate(
                        `reports.invasion.explain.${child.formulaId.slice("invasion_launch.".length)}`,
                        { result: String(Number(child.result) / 100) },
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        ))}
      </SummaryList>
    </SummarySection>
  );
}
