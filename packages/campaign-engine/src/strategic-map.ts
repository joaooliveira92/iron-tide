import type { InvasionRules } from "@bluewave/content-schema";
import {
  campaignMonthId,
  describeFleetMoveProblem,
  fleetMoveProblem,
  invasionRangeReadout,
  invasionResultsOf,
  invasionTargetsOf,
  seaRoute,
  type CampaignSnapshot,
  type FleetMoveProblem,
  type InvasionResult,
} from "@bluewave/campaign";
import { buildWorldMapView, type WorldMapView } from "./world-map.js";
import { compareCodePoints } from "@bluewave/deterministic";

export interface StrategicMapBlockedReason {
  readonly code: Extract<
    FleetMoveProblem["code"],
    "FOREIGN_STATION_ASSIGNED" | "SHIP_NOT_OPERATIONAL" | "SHIP_UNAVAILABLE"
  >;
  readonly message: string;
}

export interface StrategicMapFleetOrdersView {
  readonly fleetId: string;
  readonly fleetName: string;
  readonly areaId: string;
  readonly shipCount: number;
  readonly ships: readonly { readonly id: string; readonly name: string }[];
  readonly legalDestinations: readonly string[];
  readonly routeHops: readonly { readonly areaId: string; readonly hops: number }[];
  readonly destinationAreaId: string | null;
  readonly remainingHops: number;
  readonly blockedReason: StrategicMapBlockedReason | null;
}

export interface StrategicMapBlockadeView {
  readonly blockaderId: string;
  readonly blockadedNationId: string;
  readonly areaId: string;
  readonly establishedMonth: string;
}

export interface StrategicMapInvasionView {
  readonly warId: string;
  readonly rangeNm: number;
  readonly modifiers: readonly { readonly id: string; readonly bp: number }[];
  readonly selectedAreaId: string | null;
  readonly candidates: readonly {
    readonly areaId: string;
    readonly distanceKm: number | null;
    readonly withinRange: boolean;
    readonly protectedHome: boolean;
  }[];
  readonly lastResult?: InvasionResult;
}

export interface StrategicMapOptions {
  readonly invasion?: InvasionRules;
}

export interface StrategicMapView {
  readonly world: WorldMapView;
  readonly playerFleets: readonly StrategicMapFleetOrdersView[];
  readonly blockades: readonly StrategicMapBlockadeView[];
  readonly invasion?: readonly StrategicMapInvasionView[];
}

export function buildInvasionViews(
  snapshot: CampaignSnapshot,
  rules: InvasionRules,
  viewerNationId: string,
): StrategicMapInvasionView[] {
  const month = campaignMonthId(
    snapshot.startYear,
    snapshot.startMonth,
    Number(snapshot.turnNumber),
  );
  return snapshot.wars.wars
    .filter((war) => war.status === "ACTIVE")
    .slice()
    .sort((a, b) => compareCodePoints(a.id, b.id))
    .flatMap((war) => {
      const readout = invasionRangeReadout(snapshot, rules, war.id, viewerNationId, month);
      if (readout._tag === "Failure") return [];
      const selected = invasionTargetsOf(snapshot.wars).find(
        (t) => t.warId === war.id && t.invaderId === viewerNationId,
      );
      const lastResult = invasionResultsOf(snapshot.wars)
        .filter((r) => r.warId === war.id && r.invaderId === viewerNationId)
        .at(-1);
      return [
        {
          warId: war.id,
          rangeNm: readout.success.rangeNm,
          modifiers: readout.success.modifiers,
          selectedAreaId: selected?.areaId ?? null,
          candidates: readout.success.candidates,
          ...(lastResult === undefined ? {} : { lastResult }),
        },
      ];
    });
}

const FLEET_LEVEL_CODES = [
  "FOREIGN_STATION_ASSIGNED",
  "SHIP_NOT_OPERATIONAL",
  "SHIP_UNAVAILABLE",
] as const;

function isFleetLevelCode(
  code: FleetMoveProblem["code"],
): code is (typeof FLEET_LEVEL_CODES)[number] {
  return (FLEET_LEVEL_CODES as readonly string[]).includes(code);
}

export function buildStrategicMapView(
  snapshot: CampaignSnapshot,
  viewerNationId: string,
  options: StrategicMapOptions = {},
): StrategicMapView {
  const world = buildWorldMapView(snapshot);
  const ownWorld: WorldMapView = {
    ...world,
    fleets: world.fleets.filter((fleet) => fleet.nationId === viewerNationId),
  };

  const areaById = new Map(snapshot.world.areas.map((area) => [area.id, area]));
  const playerFleets = (snapshot.nations.get(viewerNationId)?.fleets ?? [])
    .slice()
    .sort((a, b) => compareCodePoints(a.id, b.id))
    .map((fleet) => {
      const candidates = snapshot.world.areas
        .map((area) => area.id)
        .filter((areaId) => areaId !== fleet.locationAreaId)
        .filter((areaId) => areaById.get(areaId)?.type !== "land")
        .sort((a, b) => compareCodePoints(a, b));

      const legalDestinations = candidates.filter(
        (areaId) => fleetMoveProblem(snapshot, viewerNationId, fleet.id, areaId) === null,
      );
      const routeHops = legalDestinations.map((areaId) => ({
        areaId,
        hops: seaRoute(snapshot.world, fleet.locationAreaId, areaId)?.length ?? 0,
      }));
      const remainingHops =
        fleet.destinationAreaId === undefined
          ? 0
          : (seaRoute(snapshot.world, fleet.locationAreaId, fleet.destinationAreaId)?.length ?? 0);

      let blockedReason: StrategicMapBlockedReason | null = null;
      if (legalDestinations.length === 0) {
        const probe = fleetMoveProblem(
          snapshot,
          viewerNationId,
          fleet.id,
          candidates[0] ?? fleet.locationAreaId,
        );
        if (probe !== null && isFleetLevelCode(probe.code)) {
          blockedReason = { code: probe.code, message: describeFleetMoveProblem(probe) };
        }
      }

      return {
        fleetId: fleet.id,
        fleetName: fleet.name,
        areaId: fleet.locationAreaId,
        shipCount: fleet.ships.length,
        ships: fleet.ships.map((ship) => ({ id: ship.id, name: ship.name })),
        legalDestinations,
        routeHops,
        destinationAreaId: fleet.destinationAreaId ?? null,
        remainingHops,
        blockedReason,
      };
    });

  const blockades = snapshot.wars.blockadeState
    .filter(
      (blockade) =>
        blockade.blockaderId === viewerNationId || blockade.blockadedNationId === viewerNationId,
    )
    .map((blockade) => ({
      blockaderId: blockade.blockaderId,
      blockadedNationId: blockade.blockadedNationId,
      areaId: blockade.areaId,
      establishedMonth: blockade.establishedMonth,
    }))
    .sort(
      (a, b) =>
        compareCodePoints(a.areaId, b.areaId) ||
        compareCodePoints(a.blockadedNationId, b.blockadedNationId) ||
        compareCodePoints(a.blockaderId, b.blockaderId),
    );

  const invasion =
    options.invasion === undefined
      ? undefined
      : buildInvasionViews(snapshot, options.invasion, viewerNationId);
  return {
    world: ownWorld,
    playerFleets,
    blockades,
    ...(invasion === undefined ? {} : { invasion }),
  };
}
