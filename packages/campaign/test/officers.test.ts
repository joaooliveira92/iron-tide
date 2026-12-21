import { DiagnosticCollector } from "@bluewave/diagnostics";
import { describe, expect, it } from "vite-plus/test";
import { buildOfficerRoster, OFFICER_RANKS } from "../src/officers.js";

const authored = [
  { id: "off_uk_1", nationId: "uk", name: "A", rank: "CAPTAIN", skill: 40 },
  { id: "off_uk_2", nationId: "uk", name: "B", rank: "REAR_ADMIRAL", skill: 77 },
  { id: "off_fr_1", nationId: "france", name: "C", rank: "COMMODORE", skill: 55 },
] as const;

describe("buildOfficerRoster (#585 slice 1)", () => {
  it("returns the nation's authored officers in authored order", () => {
    const collector = new DiagnosticCollector();
    const roster = buildOfficerRoster(authored, "uk", collector);
    expect(collector.hasErrors).toBe(false);
    expect(roster?.map((o) => o.id)).toEqual(["off_uk_1", "off_uk_2"]);
    for (const officer of roster ?? []) expect(OFFICER_RANKS).toContain(officer.rank);
    expect(roster?.[1]?.skill as number).toBe(77);
  });

  it("fails with a compile diagnostic instead of inventing a fallback roster", () => {
    const collector = new DiagnosticCollector();
    expect(buildOfficerRoster(authored, "portugal", collector)).toBeUndefined();
    expect(collector.hasErrors).toBe(true);
  });
});
