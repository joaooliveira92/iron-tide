import type { CampaignSnapshot } from "@bluewave/campaign";
import type { ClimateProfile } from "@bluewave/combat/weather";
import type { CommandLedger } from "@bluewave/commands";
import type { EventLedger, ExplanationTree } from "@bluewave/events";
import type { SuspendedTurn } from "@bluewave/messages";
import type { RandomLedger } from "@bluewave/random";
import type { FinancialLedger } from "./financial-ledger.js";

export const PLAYER_NATION_UNKNOWN = "PLAYER_NATION_UNKNOWN" as const;

export interface AiExplanationRecord {
  readonly nationId: string;
  readonly campaignMonth: string;
  readonly tree: ExplanationTree;
}

export interface MonthResult {
  finalSnapshot: CampaignSnapshot;
  commandLedger: CommandLedger;
  eventLedger: EventLedger;
  randomLedger: RandomLedger;
  financialLedger: FinancialLedger;
  aiExplanations?: readonly AiExplanationRecord[];
  success: boolean;
  outcome?: "completed" | "suspended" | "career_ended";
  suspended?: SuspendedTurn;
}

export interface StrategicWeatherPhaseOptions {
  readonly climateProfiles?: ReadonlyMap<string, ClimateProfile>;
}
