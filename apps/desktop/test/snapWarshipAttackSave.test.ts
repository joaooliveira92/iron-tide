import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Result, Schema } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { MonthlyReportsSchema } from "../src/shared/monthly-reports-schemas.js";
import { VALID_MONTHLY_REPORT } from "../src/main/monthlyReportFixtures.js";
import {
  applyWarshipAttackFixture,
  withWarshipAttacks,
} from "../scripts/snap-warship-attack-save.ts";

const decode = Schema.decodeUnknownResult(MonthlyReportsSchema, { onExcessProperty: "error" });

const victims = [
  { id: "uk_bb1", name: "Lion" },
  { id: "uk_bb2", name: "Tiger" },
] as const;

describe("withWarshipAttacks", () => {
  it("adds an assessment with one damaged and one sunk attack that decodes strictly", () => {
    const out = withWarshipAttacks({ reports: [VALID_MONTHLY_REPORT] }, "germany", victims);
    const decoded = decode(out);
    expect(Result.isSuccess(decoded)).toBe(true);
    if (!Result.isSuccess(decoded)) return;
    const trade = decoded.success.reports[0]?.tradeProtection;
    const outcomes = trade?.warshipAttacks?.map((a) => a.outcome);
    expect(outcomes).toEqual(["DAMAGED", "SUNK"]);
    expect(trade?.warshipAttacks?.[0]?.damageBp).toBeGreaterThan(0);
    expect(trade?.warshipAttacks?.map((a) => a.victimShipName)).toEqual(["Lion", "Tiger"]);
    expect(trade?.quota).toBeGreaterThan(0);
  });

  it("changes only the newest report", () => {
    const older = { ...VALID_MONTHLY_REPORT, reportId: "older" };
    const out = withWarshipAttacks({ reports: [VALID_MONTHLY_REPORT, older] }, "germany", victims);
    const decoded = decode(out);
    expect(Result.isSuccess(decoded) && decoded.success.reports[1]).toEqual(older);
  });

  it("refuses a store with no reports or a wrong shape", () => {
    expect(() => withWarshipAttacks({ reports: [] }, "germany", victims)).toThrow();
    expect(() => withWarshipAttacks("nope", "germany", victims)).toThrow();
  });
});

describe("applyWarshipAttackFixture", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "warship-save-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("rewrites the sidecar using the player's ships from the active save", async () => {
    const saveId = "save-1";
    await mkdir(join(dir, saveId));
    await writeFile(join(dir, "pointer.json"), JSON.stringify({ activeSaveId: saveId }));
    await writeFile(join(dir, "session.json"), JSON.stringify({ playerSlotId: "uk" }));
    await writeFile(
      join(dir, saveId, "campaign.json"),
      JSON.stringify({
        snapshot: {
          nations: {
            uk: {
              fleets: [
                {
                  ships: [
                    { id: "uk_b", name: "Beta", isUnderConstruction: false },
                    { id: "uk_a", name: "Alpha", isUnderConstruction: false },
                    { id: "uk_c", name: "Gamma", isUnderConstruction: true },
                  ],
                },
              ],
            },
            germany: { fleets: [{ ships: [{ id: "de_x", name: "X" }] }] },
          },
        },
      }),
    );
    await writeFile(
      join(dir, "monthly-reports.json"),
      JSON.stringify({ reports: [VALID_MONTHLY_REPORT] }),
    );

    await applyWarshipAttackFixture(dir);

    const decoded = decode(JSON.parse(await readFile(join(dir, "monthly-reports.json"), "utf8")));
    expect(Result.isSuccess(decoded)).toBe(true);
    if (!Result.isSuccess(decoded)) return;
    const attacks = decoded.success.reports[0]?.tradeProtection?.warshipAttacks ?? [];
    expect(attacks.map((a) => a.victimShipId)).toEqual(["uk_a", "uk_b"]);
    expect(attacks.map((a) => a.victimShipName)).toEqual(["Alpha", "Beta"]);
  });
});
