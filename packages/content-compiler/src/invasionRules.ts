import { decodeInvasionRules, type InvasionRulesDecoded } from "@bluewave/content-schema";

export function invasionFromRulesets(
  rulesets: readonly unknown[],
): InvasionRulesDecoded | undefined {
  for (const ruleset of rulesets) {
    const section = (ruleset as { readonly invasion?: unknown } | null)?.invasion;
    if (section === undefined) continue;
    return decodeInvasionRules(section);
  }
  return undefined;
}
