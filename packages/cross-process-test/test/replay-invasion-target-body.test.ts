import { readFileSync } from "node:fs";

import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { decodeReplayFile, serializeReplayFile } from "../src/replay-corpus/index.js";

const fixture = readFileSync(
  new URL("../../../golden/replays/production-1880-6m-fleet-commands.replay.json", import.meta.url),
  "utf8",
);

function withBody(body: Record<string, unknown>): string {
  const file = JSON.parse(fixture);
  const template = file.months[0].commands[0];
  file.months[0].commands = [
    { ...template, commandId: "invasion-1", idempotencyKey: "ik-invasion-1", body },
  ];
  return JSON.stringify(file);
}

const select = {
  type: "SelectInvasionTarget",
  nationId: "united_kingdom",
  warId: "war_1",
  areaId: "med_malta",
};
const cancel = { type: "CancelInvasionTarget", nationId: "united_kingdom", warId: "war_1" };

describe("replay format: invasion target command bodies", () => {
  it.each([select, cancel])("accepts and round-trips $type", (body) => {
    const decoded = decodeReplayFile(withBody(body));
    if (Result.isFailure(decoded)) throw new Error(decoded.failure.message);
    expect(decoded.success.months[0]!.commands[0]!.body).toEqual(body);
    const again = decodeReplayFile(serializeReplayFile(decoded.success));
    if (Result.isFailure(again)) throw new Error(again.failure.message);
    expect(again.success).toEqual(decoded.success);
  });

  it("rejects a missing area, a missing war and excess properties", () => {
    const { areaId: _area, ...noArea } = select;
    const { warId: _war, ...noWar } = cancel;
    expect(Result.isFailure(decodeReplayFile(withBody(noArea)))).toBe(true);
    expect(Result.isFailure(decodeReplayFile(withBody(noWar)))).toBe(true);
    expect(Result.isFailure(decodeReplayFile(withBody({ ...cancel, areaId: "x" })))).toBe(true);
    expect(Result.isFailure(decodeReplayFile(withBody({ ...select, extra: 1 })))).toBe(true);
  });
});
