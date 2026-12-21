import type { CampaignSnapshot, NationState } from "@bluewave/campaign";
import type { SafeInt } from "@bluewave/contracts";
import type { DomainEventEnvelope } from "@bluewave/events";
import { possessionTransferredEvent } from "./events.js";

export interface AreaTransferSink {
  readonly nextSeq: () => SafeInt;
  readonly append: (event: DomainEventEnvelope) => void;
}

export interface AreaTransferInput {
  readonly areaId: string;
  readonly toNationId: string;
  readonly warId: string;
  readonly campaignMonth: string;
  readonly fromNationId?: string;
  readonly repositionFleets?: boolean;
}

export interface AreaTransferResult {
  readonly snapshot: CampaignSnapshot;
  readonly possessionIds: readonly string[];
}

function repositionFleetsOut(
  nations: ReadonlyMap<string, NationState>,
  areaId: string,
  keepNationId: string,
): Map<string, NationState> {
  const next = new Map(nations);
  for (const [nationId, nation] of nations) {
    const home = nation.homeAreaId;
    if (nationId === keepNationId || home === undefined || home === areaId) continue;
    const touched = nation.fleets.some(
      (fleet) =>
        fleet.locationAreaId === areaId || fleet.ships.some((s) => s.locationAreaId === areaId),
    );
    if (!touched) continue;
    next.set(nationId, {
      ...nation,
      fleets: nation.fleets.map((fleet) => ({
        ...fleet,
        locationAreaId: fleet.locationAreaId === areaId ? home : fleet.locationAreaId,
        ships: fleet.ships.map((ship) =>
          ship.locationAreaId === areaId ? { ...ship, locationAreaId: home } : ship,
        ),
      })),
    });
  }
  return next;
}

export function transferArea(
  snapshot: CampaignSnapshot,
  input: AreaTransferInput,
  sink: AreaTransferSink,
): AreaTransferResult {
  const possessions = snapshot.world.possessions ?? [];
  const moved: string[] = [];
  for (const possession of possessions) {
    if (possession.areaId !== input.areaId) continue;
    moved.push(possession.id);
    sink.append(
      possessionTransferredEvent(
        possession.id,
        input.areaId,
        input.fromNationId ?? possession.nationId,
        input.toNationId,
        input.warId,
        sink.nextSeq(),
        input.campaignMonth,
      ),
    );
  }
  const transferred: CampaignSnapshot = {
    ...snapshot,
    world: {
      ...snapshot.world,
      areas: snapshot.world.areas.map((a) =>
        a.id === input.areaId ? { ...a, controller: input.toNationId } : a,
      ),
      possessions: possessions.map((p) =>
        p.areaId === input.areaId ? { ...p, nationId: input.toNationId } : p,
      ),
    },
  };
  return {
    snapshot:
      input.repositionFleets === true
        ? {
            ...transferred,
            nations: repositionFleetsOut(transferred.nations, input.areaId, input.toNationId),
          }
        : transferred,
    possessionIds: moved,
  };
}
