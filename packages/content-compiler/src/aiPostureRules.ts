import { type AiPostureRulesDecoded, decodeAiPostureRules } from "@bluewave/content-schema";

export function aiPostureFromRulesets(
  rulesets: readonly unknown[],
): AiPostureRulesDecoded | undefined {
  for (const ruleset of rulesets) {
    const section = (ruleset as { readonly aiPosture?: unknown } | null)?.aiPosture;
    if (section === undefined) continue;
    return decodeAiPostureRules(section);
  }
  return undefined;
}
