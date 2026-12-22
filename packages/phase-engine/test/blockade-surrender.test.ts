import type { CampaignSnapshot } from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { describe, expect, it } from "vite-plus/test";

import { MonthExecutor } from "../src/month.js";
import {
  ATTACKER_NATION,
  BATTLE_AREA,
  DEFENDER_NATION,
  makeBattleSnapshot,
  makeWar,
} from "./battle-fixtures.js";

function blockadedWar(attackerWarScore: number): CampaignSnapshot {
  const base = makeBattleSnapshot({
    attackerShips: [],
    defenderShips: [],
    wars: [makeWar({ attackerWarScore: SafeInt(attackerWarScore) })],
  });
  return {
    ...base,
    wars: {
      ...base.wars,
      blockadeState: [
        {
          blockaderId: ATTACKER_NATION,
          blockadedNationId: DEFENDER_NATION,
          areaId: BATTLE_AREA,
          establishedMonth: "1880-01",
        },
      ],
    },
    politics: {
      relations: [
        {
          nationA: DEFENDER_NATION,
          nationB: ATTACKER_NATION,
          relation: "at_war",
          tension: SafeInt(10),
          nap: false,
          since: "1880-01",
        },
      ],
      shells: {},
    },
  };
}

function afterOneMonth(snapshot: CampaignSnapshot): CampaignSnapshot {
  return new MonthExecutor().execute(snapshot, [], "seed", new DiagnosticCollector()).finalSnapshot;
}

describe("surrender on blockade war score", () => {
  it("ends the war the month blockade score alone reaches the surrender score", () => {
    const after = afterOneMonth(blockadedWar(78));
    const war = after.wars.wars[0]!;
    expect(war.attackerWarScore).toBe(80);
    expect(war.status).toBe("ENDED");
    expect(war.endDate).toBeDefined();
    expect(after.politics.relations[0]!.relation).toBe("neutral");
  });

  it("keeps the war open one point short of the surrender score", () => {
    const war = afterOneMonth(blockadedWar(77)).wars.wars[0]!;
    expect(war.attackerWarScore).toBe(79);
    expect(war.status).toBe("ACTIVE");
  });
});
