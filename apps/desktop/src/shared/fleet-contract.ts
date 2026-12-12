import type {
  FleetArea,
  FleetAreaEdge,
  FleetDivisionView,
  FleetOverBaseShip,
  FleetPort,
  MovementCommand,
  PlayerProjectionPresence,
  PresenceWarningView,
} from "@bluewave/campaign-engine";
import type { ExplanationTree } from "@bluewave/events";
import type { CommandEnvelope } from "./bridge-contract.js";
import type { MonthlyReportFuelShortage } from "./reports-contract.js";

import type { FleetTradeProjection } from "@bluewave/campaign-engine";

export type {
  FleetArea,
  FleetAreaEdge,
  FleetDivisionView,
  FleetOverBaseShip,
  FleetPort,
  FleetShipView,
  FleetTradeDuty,
  FleetTradeProjection,
  FleetTradeShipView,
  PlayerProjectionPresence,
  PlayerProjectionStation,
  PresenceWarningView,
  ShipCondition,
} from "@bluewave/campaign-engine";

export interface FleetScreenProjection {
  readonly revision: number;
  readonly month: { readonly month: number; readonly year: number };
  readonly playerNationId: string;
  readonly divisions: readonly FleetDivisionView[];
  readonly areas: readonly FleetArea[];
  readonly areaEdges: readonly FleetAreaEdge[];
  readonly ports: readonly FleetPort[];
  readonly movementCommands: readonly MovementCommand[];
  readonly presence: PlayerProjectionPresence;
  readonly overBaseShips: readonly FleetOverBaseShip[];
  readonly presenceWarnings?: readonly PresenceWarningView[];
  readonly training?: FleetTrainingProjection;
  readonly exercise?: FleetExerciseProjection;
  readonly trade?: FleetTradeProjection;
  readonly fuelShortage?: MonthlyReportFuelShortage;
}

export type TradeDutyRequest = "TRADE_PROTECTION" | "RAIDER" | "NONE";

export interface SubmitTradeDutyPayload extends CommandEnvelope {
  readonly duty: TradeDutyRequest;
  readonly shipIds: readonly string[];
}

export interface TradeDutyOutcome {
  readonly commandId: string;
  readonly duty: TradeDutyRequest;
  readonly shipCount: number;
  readonly appliedOnNextTurn: true;
}

export type TrainingSubjectId = "GUNNERY" | "NIGHT_FIGHTING" | "TORPEDO_TACTICS" | "DAMAGE_CONTROL";

export interface FleetTrainingSubjectView {
  readonly subject: TrainingSubjectId;
  readonly maintenanceAdderBp: number;
  readonly maintenanceAdderExplanation?: ExplanationTree;
  readonly funded: boolean;
  readonly fundedMonths: number;
  readonly monthsToProficiency: number;
  readonly progressExplanation?: ExplanationTree;
  readonly proficient: boolean;
  readonly effectBp: number;
  readonly effectExplanation?: ExplanationTree;
  readonly monthlyCost: number;
  readonly monthlyCostExplanation?: ExplanationTree;
}

export interface FleetTrainingSelectionView {
  readonly subjects: readonly TrainingSubjectId[];
  readonly monthlyCost: number;
  readonly monthlyCostExplanation?: ExplanationTree;
}

export interface FleetTrainingProjection {
  readonly maxSubjects: number;
  readonly proficiencyMonths: number;
  readonly subjects: readonly FleetTrainingSubjectView[];
  readonly selections: readonly FleetTrainingSelectionView[];
}

export interface FleetExerciseTensionRow {
  readonly otherNationId: string;
  readonly before: number;
  readonly after: number;
}

export interface FleetExerciseTensionPreview {
  readonly minShips: number;
  readonly increase: number;
  readonly ceiling: number;
  readonly rows: readonly FleetExerciseTensionRow[];
  readonly explanation: ExplanationTree;
}

export interface FleetExerciseProjection {
  readonly tensionPreview?: FleetExerciseTensionPreview;
  readonly maxPerCalendarYear: number;
  readonly maintenanceMultiple: number;
  readonly experienceGain: number;
  readonly experienceGainExplanation?: ExplanationTree;
  readonly nextExerciseYear: number;
  readonly heldInNextExerciseYear: number;
  readonly scheduled?: { readonly month: string; readonly shipIds: readonly string[] };
}

export interface SubmitFleetExercisePayload extends CommandEnvelope {
  readonly shipIds: readonly string[];
}

export interface FleetExerciseOutcome {
  readonly commandId: string;
  readonly shipCount: number;
  readonly appliedOnNextTurn: true;
}

export interface SubmitSpecialTrainingPayload extends CommandEnvelope {
  readonly subjects: readonly TrainingSubjectId[];
}

export interface SpecialTrainingOutcome {
  readonly commandId: string;
  readonly subjects: readonly TrainingSubjectId[];
  readonly appliedOnNextTurn: true;
}

export interface MovementCommandOutcome {
  readonly workspace: { readonly movementCommands: readonly MovementCommand[] };
  readonly command: { readonly commandId: string; readonly status: string };
}

export interface SubmitMovementCommandPayload extends CommandEnvelope {
  readonly divisionId: string;
  readonly fromAreaId: string;
  readonly toAreaId: string;
  readonly shipIds?: readonly string[];
}

export interface ReplaceMovementCommandPayload extends SubmitMovementCommandPayload {
  readonly commandId: string;
}

export interface CancelMovementCommandPayload extends CommandEnvelope {
  readonly commandId: string;
}

export type StationAssignmentIntent = "assign" | "clear";

export interface SubmitStationAssignmentPayload extends CommandEnvelope {
  readonly intent: StationAssignmentIntent;
  readonly shipIds: readonly string[];
  readonly stationAreaId?: string;
}

export type CommandableReadiness = "ACTIVE" | "RESERVE" | "MOTHBALLED";

export interface SubmitShipReadinessPayload extends CommandEnvelope {
  readonly readiness: CommandableReadiness;
  readonly shipIds: readonly string[];
}

export interface ShipReadinessOutcome {
  readonly commandId: string;
  readonly readiness: CommandableReadiness;
  readonly shipCount: number;
  readonly appliedOnNextTurn: true;
}

export interface StationAssignmentOutcome {
  readonly commandId: string;
  readonly intent: StationAssignmentIntent;
  readonly shipCount: number;
  readonly stationAreaId?: string;
  readonly appliedOnNextTurn: true;
}
