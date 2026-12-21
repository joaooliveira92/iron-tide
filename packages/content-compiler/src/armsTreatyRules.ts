import { decodeArmsTreatyRules, type ArmsTreatyRulesDecoded } from "@bluewave/content-schema";

export function armsTreatyFromRulesets(
  rulesets: readonly unknown[],
): ArmsTreatyRulesDecoded | undefined {
  for (const ruleset of rulesets) {
    const section = (ruleset as { readonly armsTreaty?: unknown } | null)?.armsTreaty;
    if (section === undefined) continue;
    return decodeArmsTreatyRules(section);
  }
  return undefined;
}
