import { decodeFuelShortageRules, type FuelShortageRulesDecoded } from "@bluewave/content-schema";

export function fuelShortageFromRulesets(
  rulesets: readonly unknown[],
): FuelShortageRulesDecoded | undefined {
  for (const ruleset of rulesets) {
    const section = (ruleset as { readonly fuelShortage?: unknown } | null)?.fuelShortage;
    if (section === undefined) continue;
    return decodeFuelShortageRules(section);
  }
  return undefined;
}
