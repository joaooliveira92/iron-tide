import type { ExplanationTree } from "@bluewave/events";
import { translate } from "../../lib/strings.js";

const SHIP_PREFIX = "fuel_shortage.ship.";

function stageText(child: ExplanationTree, names: ReadonlyMap<string, string>): string {
  if (child.formulaId.startsWith(SHIP_PREFIX)) {
    const shipId = child.formulaId.slice(SHIP_PREFIX.length);
    return translate("reports.fuel.explain.ship", {
      ship: names.get(shipId) ?? shipId,
      result: Number(child.result),
    });
  }
  const stage = child.formulaId.slice("fuel_shortage.".length);
  return translate(`reports.fuel.explain.${stage}`, { ...child.inputs });
}

export function FuelShortageExplanation({
  tree,
  names,
  testId,
}: {
  readonly tree: ExplanationTree;
  readonly names: ReadonlyMap<string, string>;
  readonly testId: string;
}) {
  return (
    <details data-testid={testId}>
      <summary className="cursor-pointer text-muted-foreground">
        {translate("reports.fuel.explain.summary")}
      </summary>
      <ul className="mt-0.5 space-y-0.5 pl-3">
        {(tree.children ?? []).map((child) => (
          <li key={child.formulaId}>{stageText(child, names)}</li>
        ))}
      </ul>
    </details>
  );
}
