import type { InvasionResult } from "@bluewave/campaign";
import type { InvasionLaunchRules } from "@bluewave/content-schema";
import { ExplanationBuilder, type ExplanationTree } from "@bluewave/events";

export const INVASION_LAUNCH_FORMULA_VERSION = "invasion_launch_v1";

const RULE_SOURCE = { kind: "ruleset", ref: "invasion.launch" } as const;
const UNIT = "bp";

export function explainInvasionLaunch(
  rules: InvasionLaunchRules,
  result: Pick<InvasionResult, "marginBp" | "probabilityBp">,
): ExplanationTree {
  const slopeTerm = Math.floor((result.marginBp * rules.marginSlopeBp) / 10_000);
  const capped = result.probabilityBp >= rules.maxBp;
  const techTerm = result.probabilityBp - rules.baseBp - slopeTerm;
  const builder = new ExplanationBuilder("invasion_launch", INVASION_LAUNCH_FORMULA_VERSION)
    .withInput("marginBp", result.marginBp)
    .withResult(result.probabilityBp)
    .withUnit(UNIT)
    .withOperation("add")
    .withSource(RULE_SOURCE);
  if (result.marginBp <= 0) return builder.build();
  builder.addChild(
    new ExplanationBuilder("invasion_launch.base", INVASION_LAUNCH_FORMULA_VERSION)
      .withResult(rules.baseBp)
      .withUnit(UNIT)
      .withSource(RULE_SOURCE)
      .build(),
  );
  builder.addChild(
    new ExplanationBuilder("invasion_launch.margin", INVASION_LAUNCH_FORMULA_VERSION)
      .withInput("marginBp", result.marginBp)
      .withInput("marginSlopeBp", rules.marginSlopeBp)
      .withResult(slopeTerm)
      .withUnit(UNIT)
      .withOperation("multiply")
      .withSource(RULE_SOURCE)
      .build(),
  );
  if (capped) {
    builder.addChild(
      new ExplanationBuilder("invasion_launch.cap", INVASION_LAUNCH_FORMULA_VERSION)
        .withResult(rules.maxBp)
        .withUnit(UNIT)
        .withOperation("clamp")
        .withSource(RULE_SOURCE)
        .build(),
    );
  } else if (techTerm > 0) {
    builder.addChild(
      new ExplanationBuilder("invasion_launch.amphibious", INVASION_LAUNCH_FORMULA_VERSION)
        .withInput("amphibiousPerTechBp", rules.amphibiousPerTechBp)
        .withResult(techTerm)
        .withUnit(UNIT)
        .withOperation("multiply")
        .withSource(RULE_SOURCE)
        .build(),
    );
  }
  return builder.build();
}
