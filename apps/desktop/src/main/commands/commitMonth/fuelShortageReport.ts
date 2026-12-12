import type { CompiledDesignVersion, FleetState, FuelShortageRules } from "@bluewave/campaign";
import { explainFuelShortage } from "@bluewave/campaign-engine";
import type { DomainEventEnvelope } from "@bluewave/events";
import type { MonthlyReportFuelShortage } from "../../../shared/reports-contract.js";

export interface FuelShortageReportInput {
  readonly events: readonly DomainEventEnvelope[];
  readonly playerNationId: string;
  readonly rules: FuelShortageRules | undefined;
  readonly fleets: readonly Pick<FleetState, "ships">[];
  readonly designs: ReadonlyMap<
    string,
    Pick<CompiledDesignVersion, "fuelType" | "normalizedDisplacementKg">
  >;
  readonly shipName: (shipId: string) => string | undefined;
}

export function fuelShortageFromEvents(
  input: FuelShortageReportInput,
): MonthlyReportFuelShortage | undefined {
  for (const { body } of input.events) {
    if (body.kind !== "FuelShortageSuffered" || body.nationId !== input.playerNationId) continue;
    const warMonths = Number(body.warMonths);
    const nationBp = Number(body.nationBp);
    const affectedShips = body.affectedShipIds.map((shipId) => ({
      shipId,
      name: input.shipName(shipId) || shipId,
    }));
    const report: MonthlyReportFuelShortage = {
      month: body.month,
      warMonths,
      blockaded: body.blockaded,
      nationBp,
      affectedShips,
      cancelledMoveFleetIds: [...body.cancelledMoveFleetIds],
    };
    if (input.rules === undefined) return report;
    const affectedIds = new Set(body.affectedShipIds);
    const stopped = new Map(
      input.fleets
        .flatMap((fleet) => fleet.ships)
        .filter((ship) => !ship.isUnderConstruction && affectedIds.has(ship.id))
        .reverse()
        .map((ship) => [ship.id, ship] as const),
    );
    const shipDesigns = [...stopped.values()].flatMap((ship) => {
      const design = input.designs.get(ship.designVersionId);
      return design === undefined ? [] : [{ shipId: ship.id, ...design }];
    });
    const explanation = explainFuelShortage({
      rules: input.rules,
      warMonths,
      blockaded: body.blockaded,
      designs: shipDesigns,
    });
    return explanation.result === nationBp ? { ...report, explanation } : report;
  }
  return undefined;
}
