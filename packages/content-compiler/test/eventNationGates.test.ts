import { describe, expect, it } from "vite-plus/test";
import { unknownEventNations } from "../src/stages/eventRules.js";

const known = new Set(["uk", "germany"]);

describe("unknownEventNations", () => {
  it("reports a nation id that no country defines", () => {
    expect(
      unknownEventNations(
        [
          { id: "navy_league", gates: { nationIds: ["uk", "britain"] } },
          { id: "kaiser", gates: { nationIds: ["germany"] } },
          { id: "open", gates: {} },
        ],
        known,
      ),
    ).toEqual([{ eventId: "navy_league", nationId: "britain" }]);
  });

  it("stays silent when the pack defines no countries", () => {
    expect(unknownEventNations([{ id: "a", gates: { nationIds: ["x"] } }], new Set())).toEqual([]);
  });
});
