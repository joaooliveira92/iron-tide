import type { MonthlyReportEntry } from "../../../../shared/reports-contract.js";
import { monthLabel } from "../month-report-format.js";
import { NarrativeMonthSummary } from "../NarrativeMonthSummary.js";
import { MonthReportExerciseSection } from "./MonthReportExerciseSection.js";
import { MonthReportFuelSection } from "./MonthReportFuelSection.js";
import { MonthReportPresenceSection } from "./MonthReportPresenceSection.js";
import { MonthReportInvasionSection } from "./MonthReportInvasionSection.js";
import { MonthReportRevolutionSection } from "./MonthReportRevolutionSection.js";
import { MonthReportTradeSection } from "./MonthReportTradeSection.js";
import { MonthReportTreasurySection } from "./MonthReportTreasurySection.js";

export function MonthlyReportView({
  report,
  previous,
  areaName,
}: {
  readonly report: MonthlyReportEntry;
  readonly previous: MonthlyReportEntry | undefined;
  readonly areaName: (id: string) => string;
}) {
  return (
    <div className="space-y-3" data-testid="monthly-report">
      <MonthReportTreasurySection treasury={report.treasury} />
      {report.presence === undefined ? null : (
        <MonthReportPresenceSection presence={report.presence} areaName={areaName} />
      )}
      {report.fleetExercise === undefined ? null : (
        <MonthReportExerciseSection exercise={report.fleetExercise} />
      )}
      {report.tradeProtection === undefined && report.neutralWars === undefined ? null : (
        <MonthReportTradeSection
          {...(report.tradeProtection === undefined ? {} : { trade: report.tradeProtection })}
          {...(report.neutralWars === undefined ? {} : { neutralWars: report.neutralWars })}
        />
      )}
      {report.fuelShortage === undefined ? null : (
        <MonthReportFuelSection fuel={report.fuelShortage} />
      )}
      {report.foreignRevolutions === undefined || report.foreignRevolutions.length === 0 ? null : (
        <MonthReportRevolutionSection revolutions={report.foreignRevolutions} />
      )}
      {report.invasions === undefined || report.invasions.length === 0 ? null : (
        <MonthReportInvasionSection invasions={report.invasions} />
      )}
      <NarrativeMonthSummary reports={[report]} areaName={areaName} />
      {previous !== undefined && (
        <details className="mt-4">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
            Previous month ({monthLabel(previous.period.from)})
          </summary>
          <div className="mt-2 space-y-3 pl-4 border-l-2 border-border">
            <NarrativeMonthSummary reports={[previous]} areaName={areaName} />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Earlier months are kept with this campaign.
          </p>
        </details>
      )}
    </div>
  );
}
