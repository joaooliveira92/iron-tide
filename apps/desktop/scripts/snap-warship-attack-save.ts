import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

export interface AttackVictim {
  readonly id: string;
  readonly name: string;
}

export const ATTACKER_NATION_ID = "germany";

const MONTHLY_REPORTS_FILE = "monthly-reports.json";

type JsonObject = Readonly<Record<string, unknown>>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new Error(`warship-attack snap save: ${message}`);
}

export function withWarshipAttacks(
  stored: unknown,
  attackerNationId: string,
  victims: readonly [AttackVictim, AttackVictim],
): unknown {
  if (!isObject(stored) || !Array.isArray(stored["reports"])) fail("no reports list");
  const [newest, ...rest]: readonly unknown[] = stored["reports"];
  if (!isObject(newest)) fail("no report to extend");
  const [damaged, sunk] = victims;
  const tradeProtection = {
    quota: 4,
    assigned: 3,
    shortfall: 1,
    shortfallBp: 2500,
    warshipAttacks: [
      {
        nationId: attackerNationId,
        boatId: `${attackerNationId}_u1`,
        victimShipId: damaged.id,
        victimShipName: damaged.name,
        outcome: "DAMAGED",
        damageBp: 3200,
      },
      {
        nationId: attackerNationId,
        boatId: `${attackerNationId}_u2`,
        victimShipId: sunk.id,
        victimShipName: sunk.name,
        outcome: "SUNK",
        damageBp: 10_000,
      },
    ],
  };
  return { ...stored, reports: [{ ...newest, tradeProtection }, ...rest] };
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8"));
}

function playerVictims(campaign: unknown, playerId: string): readonly [AttackVictim, AttackVictim] {
  if (!isObject(campaign) || !isObject(campaign["snapshot"])) fail("campaign has no snapshot");
  const nations = campaign["snapshot"]["nations"];
  const nation = isObject(nations) ? nations[playerId] : undefined;
  if (!isObject(nation) || !Array.isArray(nation["fleets"])) fail(`no fleets for ${playerId}`);
  const found: AttackVictim[] = [];
  for (const fleet of nation["fleets"]) {
    if (!isObject(fleet) || !Array.isArray(fleet["ships"])) continue;
    for (const ship of fleet["ships"]) {
      if (!isObject(ship) || ship["isUnderConstruction"] === true) continue;
      const { id, name } = ship;
      if (typeof id === "string" && typeof name === "string" && name.length > 0) {
        found.push({ id, name });
      }
    }
  }
  found.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const [first, second] = found;
  if (first === undefined || second === undefined) fail(`${playerId} has fewer than two ships`);
  return [first, second];
}

export async function applyWarshipAttackFixture(saveDir: string): Promise<void> {
  const pointer = await readJson(join(saveDir, "pointer.json"));
  const session = await readJson(join(saveDir, "session.json"));
  if (!isObject(pointer) || typeof pointer["activeSaveId"] !== "string") fail("bad pointer.json");
  if (!isObject(session) || typeof session["playerSlotId"] !== "string") fail("bad session.json");
  const campaign = await readJson(join(saveDir, pointer["activeSaveId"], "campaign.json"));
  const victims = playerVictims(campaign, session["playerSlotId"]);
  const reportsPath = join(saveDir, MONTHLY_REPORTS_FILE);
  const next = withWarshipAttacks(await readJson(reportsPath), ATTACKER_NATION_ID, victims);
  await writeFile(reportsPath, JSON.stringify(next, null, 2));
}

if (import.meta.main) {
  const dir = process.argv[2];
  if (dir === undefined) {
    process.stderr.write("usage: snap-warship-attack-save.ts SAVE_DIR\n");
    process.exit(2);
  }
  await applyWarshipAttackFixture(resolve(dir));
  process.stdout.write(`warship-attack fixture written into ${resolve(dir)}\n`);
}
