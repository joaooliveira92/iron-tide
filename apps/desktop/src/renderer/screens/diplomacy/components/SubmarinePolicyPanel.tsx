import type { SubmarinePolicy } from "@bluewave/campaign";
import { useId } from "react";
import { cn } from "../../../lib/utils.js";
import {
  SUBMARINE_POLICY_BRIEFS,
  SUBMARINE_POLICY_ORDER,
} from "../submarine-policy-presentation.js";

export interface SubmarinePolicyPanelProps {
  readonly current: SubmarinePolicy;
  readonly drafted: SubmarinePolicy | null;
  readonly busy: boolean;
  readonly onSelect: (policy: SubmarinePolicy) => void;
}

export function SubmarinePolicyPanel({
  current,
  drafted,
  busy,
  onSelect,
}: SubmarinePolicyPanelProps) {
  const descriptionId = useId();
  const chosen = drafted ?? current;
  return (
    <section className="space-y-2 rounded-md border p-3" data-testid="submarine-policy">
      <h3 className="text-sm font-medium">Submarine warfare policy</h3>
      <p className="text-xs text-muted-foreground">
        How your submarines treat enemy shipping. Pick one, then apply it from the orders bar; it
        takes effect when the month advances.
      </p>
      <div role="group" aria-label="Submarine warfare policy" className="space-y-1.5">
        {SUBMARINE_POLICY_ORDER.map((policy) => {
          const brief = SUBMARINE_POLICY_BRIEFS[policy];
          const selected = chosen === policy;
          return (
            <button
              key={policy}
              type="button"
              aria-labelledby={`${descriptionId}-${policy}-label`}
              aria-describedby={`${descriptionId}-${policy}`}
              aria-pressed={selected}
              disabled={busy}
              onClick={() => onSelect(policy)}
              className={cn(
                "w-full space-y-0.5 rounded-md border px-2.5 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                selected ? "border-primary bg-accent" : "hover:bg-accent/50",
              )}
            >
              <span
                id={`${descriptionId}-${policy}-label`}
                className="flex items-center justify-between gap-2 text-sm font-medium"
              >
                {brief.label}
                {current === policy && (
                  <span className="text-xs font-normal text-muted-foreground">In force</span>
                )}
              </span>
              <span id={`${descriptionId}-${policy}`} className="block space-y-0.5">
                <span className="block text-xs text-muted-foreground">{brief.brief}</span>
                <span className="block text-xs">{brief.effect}</span>
                <span
                  className={cn(
                    "block text-xs",
                    policy === "UNRESTRICTED" ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {brief.tensionCost}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
