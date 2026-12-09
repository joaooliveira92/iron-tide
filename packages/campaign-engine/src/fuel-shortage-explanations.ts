import {
  FUEL_SHORTAGE_BP,
  nationShortageBp,
  shipShortageBp,
  type CompiledDesignVersion,
  type FuelShortageRules,
} from "@bluewave/campaign";
import { ExplanationBuilder, type ExplanationTree } from "@bluewave/events";

export const FUEL_SHORTAGE_FORMULA_VERSION = "fuel_shortage_v1";

const ROOT_ID = "fuel_shortage";
const RULE_SOURCE = { kind: "ruleset", ref: "fuel_shortage" } as const;
const CODE_SOURCE = { kind: "code", ref: "packages/campaign/src/fuelShortage.ts" } as const;

export interface FuelShortageExplanationInput {
  readonly rules: FuelShortageRules;
  readonly warMonths: number;
  readonly blockaded: boolean;
  readonly designs: readonly (Pick<
    CompiledDesignVersion,
    "fuelType" | "normalizedDisplacementKg"
  > & { readonly shipId: string })[];
}

function stage(name: string, result: number, operation: "add" | "multiply" | "clamp") {
  return new ExplanationBuilder(`${ROOT_ID}.${name}`, FUEL_SHORTAGE_FORMULA_VERSION)
    .withResult(result)
    .withUnit("bp")
    .withOperation(operation)
    .withSource(CODE_SOURCE);
}

export function explainFuelShortage(input: FuelShortageExplanationInput): ExplanationTree {
  const { rules, warMonths, blockaded } = input;
  const grownBp = rules.baseBp + rules.perWarMonthBp * warMonths;
  const blockadedBp = blockaded
    ? Math.floor((grownBp * rules.blockadeMultiplierBp) / FUEL_SHORTAGE_BP)
    : grownBp;
  const nationBp = nationShortageBp(rules, warMonths, blockaded);
  const root = new ExplanationBuilder(ROOT_ID, FUEL_SHORTAGE_FORMULA_VERSION)
    .withInput("warMonths", warMonths)
    .withInput("blockaded", blockaded ? 1 : 0)
    .withResult(nationBp)
    .withUnit("bp")
    .withOperation("identity")
    .withSource(RULE_SOURCE)
    .addChild(
      stage("war_duration", grownBp, "add")
        .withInput("baseBp", rules.baseBp)
        .withInput("perWarMonthBp", rules.perWarMonthBp)
        .withInput("warMonths", warMonths)
        .withSource(RULE_SOURCE)
        .build(),
    )
    .addChild(
      stage("blockade", blockadedBp, "multiply")
        .withInput("blockaded", blockaded ? 1 : 0)
        .withInput("multiplierBp", blockaded ? rules.blockadeMultiplierBp : FUEL_SHORTAGE_BP)
        .withSource(RULE_SOURCE)
        .build(),
    )
    .addChild(stage("cap", nationBp, "clamp").withInput("maxNationBp", rules.maxNationBp).build());
  for (const design of [...input.designs].sort((a, b) => (a.shipId < b.shipId ? -1 : 1))) {
    const shipBp = shipShortageBp(rules, nationBp, design);
    root.addChild(
      new ExplanationBuilder(`${ROOT_ID}.ship.${design.shipId}`, FUEL_SHORTAGE_FORMULA_VERSION)
        .withInput("nationBp", nationBp)
        .withInput("displacementKg", Number(design.normalizedDisplacementKg))
        .withInput("referenceDisplacementKg", rules.referenceDisplacementKg)
        .withInput("mixedPlant", design.fuelType === "MIXED" ? 1 : 0)
        .withInput("mixedShareBp", rules.mixedShareBp)
        .withResult(shipBp)
        .withUnit("bp")
        .withOperation("multiply")
        .withSource(RULE_SOURCE)
        .build(),
    );
  }
  return root.build();
}
