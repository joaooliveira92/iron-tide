import type { SubmarinePolicy } from "@bluewave/campaign";

export interface SubmarinePolicyBrief {
  readonly label: string;
  readonly brief: string;
  readonly effect: string;
  readonly tensionCost: string;
}

export const SUBMARINE_POLICY_ORDER: readonly SubmarinePolicy[] = [
  "PRIZE_RULES",
  "FLEET_SUPPORT",
  "UNRESTRICTED",
];

export const SUBMARINE_POLICY_BRIEFS: Readonly<Record<SubmarinePolicy, SubmarinePolicyBrief>> = {
  PRIZE_RULES: {
    label: "Prize rules",
    brief: "Stop and search merchants before sinking them",
    effect: "Boats balance merchant shipping against enemy warships.",
    tensionCost: "No tension cost: neutral nations are not provoked.",
  },
  FLEET_SUPPORT: {
    label: "Fleet support",
    brief: "Hunt enemy warships alongside the battle fleet",
    effect: "Boats favour warships over merchants, so they hurt enemy trade far less.",
    tensionCost: "No tension cost: neutral nations are not provoked.",
  },
  UNRESTRICTED: {
    label: "Unrestricted warfare",
    brief: "Sink merchant ships on sight",
    effect:
      "Boats hit enemy merchant shipping harder but give up warship hunting, so fleet support suffers.",
    tensionCost:
      "Each month you have an active submarine, every neutral or trade-agreement partner may gain one tension with you. A partner at maximum tension can declare war on you.",
  },
};
