import type { CampaignSnapshot } from "@bluewave/campaign";
import {
  AI_WAR_WITHDRAWAL_FORMULA,
  decideWarSorties,
  decideWarWithdrawals,
  explainWarWithdrawal,
} from "@bluewave/ai";
import { warDeclarationFromRulesets } from "@bluewave/content-compiler";
import { describe, expect, it } from "vite-plus/test";

import { compileProductionCampaign } from "../src/production-pack.js";

const AI = "france";
const ENEMY = "germany";
const FIELD = "ger_ndgermany_coast";
const HOME = "fra_chan_coast";
const FLEET = "fleet_fra_med";

const { state, bundle } = compileProductionCampaign();
const decoded = warDeclarationFromRulesets(bundle.rulesets);
if (decoded === undefined || !decoded.ok) throw new Error("production warDeclaration missing");
const rules = decoded.value;
const ratio = rules.withdrawalStrengthRatioBp;
if (ratio === undefined) throw new Error("production withdrawalStrengthRatioBp missing");
const base: CampaignSnapshot = state.snapshot;

type Nation = NonNullable<ReturnType<CampaignSnapshot["nations"]["get"]>>;

function completedShip(nation: Nation) {
  const ship = nation.fleets.flatMap((f) => f.ships).find((s) => !s.isUnderConstruction);
  if (ship === undefined) throw new Error("no completed ship");
  return ship;
}

function withFieldBattle(ownShips: number, enemyShips: number): CampaignSnapshot {
  const own = base.nations.get(AI)!;
  const enemy = base.nations.get(ENEMY)!;
  const ownTemplate = completedShip(own);
  const enemyTemplate = completedShip(enemy);
  const nations = new Map(base.nations);
  nations.set(AI, {
    ...own,
    fleets: own.fleets.map((fleet) =>
      fleet.id === FLEET
        ? {
            ...fleet,
            locationAreaId: FIELD,
            ships: Array.from({ length: ownShips }, (_, i) => ({
              ...ownTemplate,
              id: `own_${i}`,
              locationAreaId: FIELD,
              isUnderConstruction: false,
            })),
          }
        : fleet,
    ),
  });
  nations.set(ENEMY, {
    ...enemy,
    fleets: enemy.fleets.map((fleet) => ({
      ...fleet,
      locationAreaId: FIELD,
      ships: Array.from({ length: enemyShips }, (_, i) => ({
        ...enemyTemplate,
        id: `enemy_${i}`,
        locationAreaId: FIELD,
        isUnderConstruction: false,
      })),
    })),
  });
  return { ...base, nations };
}

describe("AI fleet withdrawal when outmatched on the production 1880 start (#1023)", () => {
  it("authors a withdrawal ratio on the production ruleset", () => {
    expect(ratio).toBeGreaterThan(0);
  });

  it("pulls a badly outnumbered fleet back to its home area", () => {
    const outnumbered = withFieldBattle(1, 4);
    const [withdrawal] = decideWarWithdrawals(outnumbered, AI, ENEMY, ratio);
    expect(withdrawal).toMatchObject({
      fleetId: FLEET,
      toAreaId: HOME,
      ownShips: 1,
      enemyShips: 4,
    });
    expect(decideWarWithdrawals(outnumbered, AI, ENEMY, ratio)).toEqual([withdrawal]);
  });

  it("holds the line at parity or at exactly the authored ratio", () => {
    expect(decideWarWithdrawals(withFieldBattle(2, 2), AI, ENEMY, ratio)).toEqual([]);
    const enemyShips = 4;
    const ownShips = Math.ceil((enemyShips * ratio) / 10_000);
    expect(decideWarWithdrawals(withFieldBattle(ownShips, enemyShips), AI, ENEMY, ratio)).toEqual(
      [],
    );
    expect(
      decideWarWithdrawals(withFieldBattle(Math.max(ownShips - 1, 1), 40), AI, ENEMY, ratio),
    ).toHaveLength(1);
  });

  it("does nothing when the fleet is already home, moving, or the enemy is absent", () => {
    const home = withFieldBattle(1, 4);
    const own = home.nations.get(AI)!;
    const stayed = new Map(home.nations).set(AI, {
      ...own,
      fleets: own.fleets.map((f) => (f.id === FLEET ? { ...f, locationAreaId: HOME } : f)),
    });
    expect(decideWarWithdrawals({ ...home, nations: stayed }, AI, ENEMY, ratio)).toEqual([]);
    const moving = new Map(home.nations).set(AI, {
      ...own,
      fleets: own.fleets.map((f) => (f.id === FLEET ? { ...f, destinationAreaId: HOME } : f)),
    });
    expect(decideWarWithdrawals({ ...home, nations: moving }, AI, ENEMY, ratio)).toEqual([]);
    expect(decideWarWithdrawals(base, AI, ENEMY, ratio)).toEqual([]);
  });

  it("does nothing when the nation has no home area", () => {
    const outnumbered = withFieldBattle(1, 4);
    const own = outnumbered.nations.get(AI)!;
    const { homeAreaId: _home, ...homeless } = own;
    const nations = new Map(outnumbered.nations).set(AI, homeless as typeof own);
    expect(decideWarWithdrawals({ ...outnumbered, nations }, AI, ENEMY, ratio)).toEqual([]);
  });

  it("does not sortie a fleet back into an area where it would be outmatched", () => {
    const outnumbered = withFieldBattle(1, 4);
    const own = outnumbered.nations.get(AI)!;
    const homeward = new Map(outnumbered.nations).set(AI, {
      ...own,
      fleets: own.fleets.map((f) =>
        f.id === FLEET
          ? {
              ...f,
              locationAreaId: HOME,
              ships: f.ships.map((ship) => ({ ...ship, locationAreaId: HOME })),
            }
          : f,
      ),
    });
    const retreated = { ...outnumbered, nations: homeward };
    const unguarded = decideWarSorties(retreated, AI, ENEMY);
    expect(unguarded.some((s) => s.fleetId === FLEET)).toBe(true);
    const guarded = decideWarSorties(retreated, AI, ENEMY, ratio);
    expect(guarded.some((s) => s.fleetId === FLEET)).toBe(false);
  });

  it("still sorties when the fleet would not be outmatched", () => {
    expect(decideWarSorties(base, AI, ENEMY, ratio).length).toBeGreaterThan(0);
  });

  it("explains a withdrawal with its own formula", () => {
    const [withdrawal] = decideWarWithdrawals(withFieldBattle(1, 4), AI, ENEMY, ratio);
    const tree = explainWarWithdrawal(AI, ratio, withdrawal!);
    expect(tree.formulaId).toBe(AI_WAR_WITHDRAWAL_FORMULA);
  });
});
