import {
  FUEL_SHORTAGE_BP,
  FUEL_SHORTAGE_REASON_CODE,
  hasOilAccess,
  isNationBlockaded,
  nationShortageBp,
  shipShortageBp,
  warMonthsAtWar,
  type FleetState,
  type NationState,
  type Ship,
} from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import { canonicalSerialize, sha256Hex } from "@bluewave/deterministic";
import type { DomainEventEnvelope } from "@bluewave/events";
import type { PhaseContext } from "./pipeline.js";

const FUEL_EVENT_VERSION = "0.1.0" as const;
const FUEL_STREAM_FAMILY = "fuel/shortage";

const byId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function withoutMarker(ship: Ship): Ship {
  const { fuelShortage: _marker, ...rest } = ship;
  return rest;
}

function withoutDestination(fleet: FleetState): FleetState {
  const { destinationAreaId: _destination, ...rest } = fleet;
  return rest;
}

export function fuelShortageSufferedEvent(
  nationId: string,
  detail: {
    readonly warMonths: number;
    readonly blockaded: boolean;
    readonly nationBp: number;
    readonly affectedShipIds: readonly string[];
    readonly cancelledMoveFleetIds: readonly string[];
  },
  seq: SafeInt,
  campaignMonth: string,
): DomainEventEnvelope {
  return {
    eventId: `FuelShortageSuffered-${nationId}-${String(seq)}`,
    version: FUEL_EVENT_VERSION,
    aggregateType: "nation",
    aggregateId: nationId,
    eventType: "FuelShortageSuffered",
    timestamp: `${campaignMonth}-01T00:00:00.000Z`,
    body: {
      kind: "FuelShortageSuffered",
      nationId,
      month: campaignMonth,
      warMonths: SafeInt(detail.warMonths),
      blockaded: detail.blockaded,
      nationBp: SafeInt(detail.nationBp),
      affectedShipIds: [...detail.affectedShipIds],
      cancelledMoveFleetIds: [...detail.cancelledMoveFleetIds],
    },
    sequenceNumber: seq,
  };
}

function clearMarkers(nation: NationState): NationState {
  if (!nation.fleets.some((f) => f.ships.some((s) => s.fuelShortage === true))) return nation;
  return {
    ...nation,
    fleets: nation.fleets.map((fleet) => ({ ...fleet, ships: fleet.ships.map(withoutMarker) })),
  };
}

export function applyFuelShortageForMonth(ctx: PhaseContext): void {
  const rules = ctx.engineOptions?.fuelShortage;
  if (rules === undefined) return;
  const nations = ctx.snapshot.read("nations");
  const wars = ctx.snapshot.read("wars");
  const designs = ctx.snapshot.read("designs");
  const rulesetVersion = ctx.snapshot.read("rulesetVersion");
  const month = ctx.campaignMonth;
  const engine = ctx.rng.engine();
  const updated = new Map(nations);
  let changed = false;

  for (const nationId of [...nations.keys()].sort(byId)) {
    const original = nations.get(nationId)!;
    let nation = clearMarkers(original);
    const warMonths = warMonthsAtWar(wars.wars, nationId, month);
    const exposed =
      warMonths !== undefined &&
      !hasOilAccess(rules, nationId) &&
      nation.fleets.some((fleet) =>
        fleet.ships.some((ship) => designs.get(ship.designVersionId)?.fuelType !== undefined),
      );
    if (exposed) {
      const blockaded = isNationBlockaded(wars.blockadeState, nationId, month);
      const nationBp = nationShortageBp(rules, warMonths, blockaded);
      const affected = new Set<string>();
      const ships = nation.fleets
        .flatMap((fleet) => fleet.ships)
        .filter((ship) => !ship.isUnderConstruction)
        .sort((a, b) => byId(a.id, b.id));
      for (const ship of ships) {
        const design = designs.get(ship.designVersionId);
        const chanceBp = shipShortageBp(rules, nationBp, design);
        if (chanceBp <= 0) continue;
        const entityKey = `${nationId}/${ship.id}/${month}`;
        const draw = Math.floor(
          engine.stream(`${FUEL_STREAM_FAMILY}/${entityKey}`).next() * FUEL_SHORTAGE_BP,
        );
        const hit = draw < chanceBp;
        ctx.randomLedger.record({
          streamId: FUEL_STREAM_FAMILY,
          entityKey,
          phase: "fleet_movement",
          rulesetVersion,
          inputHash: sha256Hex(
            canonicalSerialize({ entityKey, chanceBp, fuelType: design?.fuelType, blockaded }),
          ),
          draw,
          outcome: hit ? "HIT" : "MISS",
          reasonCode: FUEL_SHORTAGE_REASON_CODE,
        });
        if (hit) affected.add(ship.id);
      }
      if (affected.size > 0) {
        const cancelled: string[] = [];
        nation = {
          ...nation,
          fleets: nation.fleets.map((fleet) => {
            const hit = fleet.ships.some((s) => affected.has(s.id));
            if (!hit) return fleet;
            const marked = {
              ...fleet,
              ships: fleet.ships.map((s) =>
                affected.has(s.id) ? { ...s, fuelShortage: true as const } : s,
              ),
            };
            if (fleet.destinationAreaId === undefined) return marked;
            cancelled.push(fleet.id);
            return withoutDestination(marked);
          }),
        };
        ctx.eventLedger.append(
          fuelShortageSufferedEvent(
            nationId,
            {
              warMonths,
              blockaded,
              nationBp,
              affectedShipIds: [...affected].sort(byId),
              cancelledMoveFleetIds: cancelled.sort(byId),
            },
            ctx.nextSeq(),
            month,
          ),
        );
      }
    }
    if (nation !== original) {
      updated.set(nationId, nation);
      changed = true;
    }
  }
  if (changed) ctx.snapshot.write("nations", updated);
}
