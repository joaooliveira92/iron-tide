import type { CampaignSnapshot } from "@bluewave/campaign";
import {
  type AiPostureRules,
  CANONICAL_RESEARCH_FIELD_IDS,
  MAX_HIGH_PRIORITY_FIELDS,
  type NationTrait,
} from "@bluewave/content-schema";
import { ExplanationBuilder, type ExplanationTree } from "@bluewave/events";

export const AI_BUDGET_FORMULA = "ai_budget_choice";
export const AI_BUDGET_VERSION = "ai_budget_choice_v1";
export const AI_RESEARCH_FORMULA = "ai_research_choice";
export const AI_RESEARCH_VERSION = "ai_research_choice_v1";
const RULESET_SOURCE = { kind: "ruleset", ref: "aiPosture" } as const;

type PostureSnapshot = Pick<CampaignSnapshot, "politics">;

function compareCodePoints(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function rivalOf(
  snapshot: PostureSnapshot,
  nationId: string,
  rules: Pick<AiPostureRules, "rivalTensionFloor"> | undefined,
): string | undefined {
  if (rules === undefined) return undefined;
  let best: { id: string; rank: number } | undefined;
  for (const r of snapshot.politics?.relations ?? []) {
    if (r.nationA !== nationId && r.nationB !== nationId) continue;
    if (r.relation === "allied" || r.nap) continue;
    const other = r.nationA === nationId ? r.nationB : r.nationA;
    const rank = r.relation === "at_war" ? Number.MAX_SAFE_INTEGER : r.tension;
    if (r.relation !== "at_war" && rank < rules.rivalTensionFloor) continue;
    if (
      best === undefined ||
      rank > best.rank ||
      (rank === best.rank && compareCodePoints(other, best.id) < 0)
    ) {
      best = { id: other, rank };
    }
  }
  return best?.id;
}

export function researchFocusFields(
  traits: readonly NationTrait[],
  hasRival: boolean,
  rules: Pick<AiPostureRules, "rivalResearchFields" | "traitResearchFields"> | undefined,
): readonly string[] {
  if (rules === undefined) return [];
  const wanted = new Set<string>(hasRival ? rules.rivalResearchFields : []);
  for (const trait of traits) for (const f of rules.traitResearchFields[trait] ?? []) wanted.add(f);
  return CANONICAL_RESEARCH_FIELD_IDS.filter((f) => wanted.has(f));
}

export function applyResearchFocus(
  highFields: ReadonlySet<string>,
  focus: readonly string[],
): ReadonlySet<string> {
  if (focus.length === 0) return highFields;
  const result = new Set<string>(focus.slice(0, MAX_HIGH_PRIORITY_FIELDS));
  for (const f of CANONICAL_RESEARCH_FIELD_IDS) {
    if (result.size >= MAX_HIGH_PRIORITY_FIELDS) break;
    if (highFields.has(f)) result.add(f);
  }
  return result;
}

export function shipPreferringTraitsOf(
  traits: readonly NationTrait[],
  rules: Pick<AiPostureRules, "shipPreferringTraits"> | undefined,
): readonly NationTrait[] {
  const preferring = rules?.shipPreferringTraits ?? [];
  return traits.filter((t) => preferring.includes(t));
}

export function prefersShipProjects(
  traits: readonly NationTrait[],
  hasRival: boolean,
  rules: Pick<AiPostureRules, "shipPreferringTraits"> | undefined,
): boolean {
  return hasRival || shipPreferringTraitsOf(traits, rules).length > 0;
}

export interface BudgetChoiceEvidence {
  readonly nationId: string;
  readonly rivalId: string | undefined;
  readonly rivalTensionFloor: number;
  readonly shipTraits: readonly NationTrait[];
  readonly legalProjects: number;
  readonly candidateProjects: number;
  readonly projectId: string;
  readonly amount: number;
}

export function explainBudgetChoice(evidence: BudgetChoiceEvidence): ExplanationTree {
  return new ExplanationBuilder(AI_BUDGET_FORMULA, AI_BUDGET_VERSION)
    .withInput("nationId", evidence.nationId)
    .withInput("rivalId", evidence.rivalId ?? "none")
    .withInput("rivalTensionFloor", evidence.rivalTensionFloor)
    .withInput("shipTraits", evidence.shipTraits.join(",") || "none")
    .withInput("projectId", evidence.projectId)
    .withIntermediate("legalProjects", evidence.legalProjects)
    .withIntermediate("candidateProjects", evidence.candidateProjects)
    .withResult(evidence.amount)
    .withOperation("identity")
    .withSource(RULESET_SOURCE)
    .build();
}

export interface ResearchChoiceEvidence {
  readonly nationId: string;
  readonly rivalId: string | undefined;
  readonly rivalTensionFloor: number;
  readonly traits: readonly NationTrait[];
  readonly focus: readonly string[];
  readonly high: ReadonlySet<string>;
}

export function explainResearchChoice(evidence: ResearchChoiceEvidence): ExplanationTree {
  const high = CANONICAL_RESEARCH_FIELD_IDS.filter((f) => evidence.high.has(f));
  return new ExplanationBuilder(AI_RESEARCH_FORMULA, AI_RESEARCH_VERSION)
    .withInput("nationId", evidence.nationId)
    .withInput("rivalId", evidence.rivalId ?? "none")
    .withInput("rivalTensionFloor", evidence.rivalTensionFloor)
    .withInput("traits", evidence.traits.join(",") || "none")
    .withInput("focusFields", evidence.focus.join(",") || "none")
    .withInput("highFields", high.join(","))
    .withResult(high.length)
    .withOperation("identity")
    .withSource(RULESET_SOURCE)
    .build();
}
