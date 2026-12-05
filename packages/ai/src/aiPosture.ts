import type { CampaignSnapshot } from "@bluewave/campaign";
import {
  CANONICAL_RESEARCH_FIELD_IDS,
  MAX_HIGH_PRIORITY_FIELDS,
  type NationTrait,
} from "@bluewave/content-schema";

export const AI_RIVAL_TENSION_FLOOR = 5;

export const RIVAL_RESEARCH_FIELDS: readonly string[] = ["GUNNERY", "FIRE_CONTROL", "TORPEDOES"];

export const TRAIT_RESEARCH_FIELDS: Readonly<Partial<Record<NationTrait, readonly string[]>>> = {
  technology_leader: ["FIRE_CONTROL", "RADAR_AND_ELECTRONICS"],
  efficient_shipbuilding: ["HULL_CONSTRUCTION"],
  global_naval_power: ["MACHINERY", "AMPHIBIOUS_OPERATIONS"],
  attention_to_detail: ["DAMAGE_CONTROL"],
  cautious: ["DAMAGE_CONTROL", "INFRASTRUCTURE"],
  surprise_attack: ["TORPEDOES", "SUBMARINES"],
  kamikaze: ["TORPEDOES"],
};

const SHIP_PREFERRING_TRAITS: readonly NationTrait[] = [
  "global_naval_power",
  "efficient_shipbuilding",
];

type PostureSnapshot = Pick<CampaignSnapshot, "politics">;

function compareCodePoints(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function rivalOf(snapshot: PostureSnapshot, nationId: string): string | undefined {
  let best: { id: string; rank: number } | undefined;
  for (const r of snapshot.politics?.relations ?? []) {
    if (r.nationA !== nationId && r.nationB !== nationId) continue;
    if (r.relation === "allied" || r.nap) continue;
    const other = r.nationA === nationId ? r.nationB : r.nationA;
    const rank = r.relation === "at_war" ? Number.MAX_SAFE_INTEGER : r.tension;
    if (r.relation !== "at_war" && rank < AI_RIVAL_TENSION_FLOOR) continue;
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
): readonly string[] {
  const wanted = new Set<string>(hasRival ? RIVAL_RESEARCH_FIELDS : []);
  for (const trait of traits) for (const f of TRAIT_RESEARCH_FIELDS[trait] ?? []) wanted.add(f);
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

export function prefersShipProjects(traits: readonly NationTrait[], hasRival: boolean): boolean {
  return hasRival || SHIP_PREFERRING_TRAITS.some((t) => traits.includes(t));
}
