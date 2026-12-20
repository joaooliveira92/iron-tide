import type {
  EconomyStatus,
  OutlookUnrestDrag,
  PlayerProjection,
  ResearchUnfundedReason,
} from "@bluewave/campaign-engine";
import type { ExplanationTree } from "@bluewave/events";

export interface TreasuryBreakdown {
  readonly income: number;
  readonly colonyIncome?: number;
  readonly unrestDrag?: OutlookUnrestDrag;
  readonly unrestDragExplanation?: ExplanationTree;
  readonly obligations: number;
  readonly fleetMaintenance: number;
  readonly researchSpend: number;
  readonly researchRequested: number;
  readonly researchCap: number;
  readonly researchUnfundedReason: ResearchUnfundedReason | undefined;
  readonly plannedConstruction: number;
  readonly totalExpenditure: number;
  readonly projectedSurplusDeficit: number;
  readonly status: EconomyStatus;
  readonly shortfall: number;
  readonly availableFunds: number;
  readonly projectedMonthEndFunds: number;
  readonly runwayMonths: number | undefined;
  readonly netExplanation: ExplanationTree | undefined;
  readonly monthEndExplanation: ExplanationTree | undefined;
  readonly runwayExplanation: ExplanationTree | undefined;
  readonly appropriationExplanation: ExplanationTree | undefined;
}

export function summarizeTreasury(projection: PlayerProjection): TreasuryBreakdown {
  const economy = projection.economy;
  return {
    income: economy.monthlyAppropriation,
    ...(economy.colonyIncome === undefined ? {} : { colonyIncome: economy.colonyIncome }),
    ...(economy.unrestDrag === undefined ? {} : { unrestDrag: economy.unrestDrag }),
    ...(economy.unrestDragExplanation === undefined
      ? {}
      : { unrestDragExplanation: economy.unrestDragExplanation }),
    obligations: economy.obligations,
    fleetMaintenance: economy.maintenanceCost,
    researchSpend: economy.researchSpend,
    researchRequested: economy.researchRequested,
    researchCap: economy.researchCap,
    researchUnfundedReason: economy.researchUnfundedReason,
    plannedConstruction: economy.plannedConstruction,
    totalExpenditure: economy.obligations + economy.maintenanceCost + economy.researchSpend,
    projectedSurplusDeficit: projection.projectedSurplusDeficit,
    status: economy.status,
    shortfall: economy.shortfall,
    availableFunds: economy.treasury,
    projectedMonthEndFunds: economy.monthEndTreasury,
    runwayMonths: economy.runwayMonths,
    netExplanation: economy.netExplanation,
    monthEndExplanation: economy.monthEndExplanation,
    runwayExplanation: economy.runwayExplanation,
    appropriationExplanation: economy.appropriationExplanation,
  };
}
