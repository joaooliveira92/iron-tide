import type { OutlookUnrestDrag } from "@bluewave/campaign";
import { ExplanationBuilder, type ExplanationTree } from "@bluewave/events";

export const UNREST_ECONOMY_FORMULA_VERSION = "unrest_economy_v1";

const RULE_SOURCE = { kind: "ruleset", ref: "unrest_rules.economy" } as const;
const COLONY_SOURCE = { kind: "ruleset", ref: "colony_income_rules" } as const;
const UNIT_BP = "bp";

function factorChild(
  formulaId: string,
  factorBp: number,
  source: typeof RULE_SOURCE | typeof COLONY_SOURCE,
): ExplanationTree {
  return new ExplanationBuilder(formulaId, UNREST_ECONOMY_FORMULA_VERSION)
    .withInput("factorBp", factorBp)
    .withResult(factorBp)
    .withUnit(UNIT_BP)
    .withSource(source)
    .build();
}

export function explainUnrestEconomy(drag: OutlookUnrestDrag): ExplanationTree {
  const builder = new ExplanationBuilder("economy_unrest_drag", UNREST_ECONOMY_FORMULA_VERSION)
    .withInput("unrest", drag.unrest)
    .withInput("startLevel", drag.startLevel)
    .withIntermediate("levelsOver", drag.levelsOver)
    .withResult(drag.levelsOver)
    .withUnit("unrest")
    .withOperation("subtract")
    .withSource(RULE_SOURCE)
    .addChild(factorChild("economy_unrest_drag.growth", drag.growthFactorBp, RULE_SOURCE))
    .addChild(factorChild("economy_unrest_drag.colony", drag.colonyFactorBp, RULE_SOURCE));
  if (drag.colonyDecayFactorBp !== undefined)
    builder.addChild(
      factorChild("economy_unrest_drag.colonyDecay", drag.colonyDecayFactorBp, COLONY_SOURCE),
    );
  builder.addChild(
    factorChild("economy_unrest_drag.researchCapShare", drag.researchCapShareBp, RULE_SOURCE),
  );
  return builder.build();
}
