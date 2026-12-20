import type { StrategicMapInvasionView } from "@bluewave/campaign-engine";
import { cn } from "../../../lib/utils.js";

export interface InvasionPlanPanelProps {
  readonly invasions: readonly StrategicMapInvasionView[];
  readonly areaLabel: (areaId: string) => string;
  readonly draftedAreaId: string | null;
  readonly busy: boolean;
  readonly onSelect: (warId: string, areaId: string | null) => void;
}

const OUTCOME_TEXT: Record<string, string> = {
  NO_SUPERIORITY: "No naval superiority in the theater; no landing attempted.",
  NOT_LAUNCHED: "Launch roll failed; the invasion was held back.",
  LAUNCHED: "Invasion fleet sailed and met resistance.",
  LANDED: "Escort battle won; troops landed.",
  REPULSED: "Escort battle lost; the landing was repulsed.",
  UNOPPOSED: "Unopposed landing; possession taken.",
  SURPRISE_STRUCK: "Surprise attack struck the enemy at anchor.",
  SURPRISE_NONE: "No surprise attack was possible.",
};

export function invasionOutcomeText(outcome: string): string {
  return OUTCOME_TEXT[outcome] ?? outcome;
}

export function InvasionPlanPanel({
  invasions,
  areaLabel,
  draftedAreaId,
  busy,
  onSelect,
}: InvasionPlanPanelProps) {
  if (invasions.length === 0) return null;
  return (
    <section className="space-y-2 rounded-md border p-3" data-testid="invasion-plan">
      <h3 className="text-sm font-medium">Invasion planning</h3>
      <p className="text-xs text-muted-foreground">
        Pick an enemy possession within range, then apply it from the orders bar. Each month the
        navy rolls a launch; the odds grow with your naval margin and amphibious research.
      </p>
      {invasions.map((view) => {
        const chosen = draftedAreaId ?? view.selectedAreaId;
        return (
          <div key={view.warId} className="space-y-1.5" data-testid={`invasion-war-${view.warId}`}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">War {view.warId}</span>
              <span className="text-muted-foreground">Range {view.rangeNm} nm</span>
            </div>
            <div
              role="group"
              aria-label={`Invasion target for ${view.warId}`}
              className="space-y-1"
            >
              {view.candidates.map((candidate) => {
                const blocked = !candidate.withinRange || candidate.protectedHome;
                const selected = chosen === candidate.areaId;
                return (
                  <button
                    key={candidate.areaId}
                    type="button"
                    aria-pressed={selected}
                    disabled={busy || blocked}
                    onClick={() => onSelect(view.warId, candidate.areaId)}
                    className={cn(
                      "flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                      selected ? "border-primary bg-accent" : "hover:bg-accent/50",
                    )}
                  >
                    <span>{areaLabel(candidate.areaId)}</span>
                    <span className="text-xs text-muted-foreground">
                      {candidate.protectedHome
                        ? "Home area, protected"
                        : candidate.withinRange
                          ? "In range"
                          : "Out of range"}
                    </span>
                  </button>
                );
              })}
            </div>
            {view.selectedAreaId !== null && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onSelect(view.warId, null)}
                className="text-xs underline disabled:opacity-60"
              >
                Cancel invasion of {areaLabel(view.selectedAreaId)}
              </button>
            )}
            {view.lastResult !== undefined && (
              <p className="text-xs" data-testid="invasion-last-result">
                {view.lastResult.month}: {invasionOutcomeText(view.lastResult.outcome)}
              </p>
            )}
          </div>
        );
      })}
    </section>
  );
}
