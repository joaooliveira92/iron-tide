import { CampaignOfficerSchema } from "@bluewave/content-schema";
import { DiagnosticCollector } from "@bluewave/diagnostics";
import { Schema } from "effect";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";

import { Compiler } from "../src/index.js";
import { buildFullSurfaceInput } from "../src/fullSurface.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const contentDir = resolve(here, "..", "..", "..", "content", "production", "1880");

interface OfficerRow {
  id: string;
  nationId: string;
  name: string;
  rank: string;
  skill: number;
  provenance?: { confidence: string; sourceStatus: string };
}

function compile(edit?: (rows: OfficerRow[]) => OfficerRow[]) {
  const collector = new DiagnosticCollector();
  const input = buildFullSurfaceInput(resolve(contentDir, "pack.json"), contentDir, collector)!;
  const path = input.officerFiles![0]!;
  const documents = { ...input.documents } as Record<string, unknown>;
  if (edit !== undefined) documents[path] = edit([...(documents[path] as OfficerRow[])]);
  const output = new Compiler().compile(
    { ...input, documents },
    new AbortController().signal,
    collector,
  );
  return { collector, output };
}

describe("1880 authored officers (#585 slice 1)", () => {
  const { collector, output } = compile();
  const officers = (output!.bundle.campaign?.officers ?? []) as OfficerRow[];

  it("compiles every authored officer, sorted by id", () => {
    expect(collector.hasErrors).toBe(false);
    expect(officers.length).toBe(82);
    expect(officers.map((o) => o.id)).toEqual(officers.map((o) => o.id).sort());
  });

  it("marks every officer PROVISIONAL until sourced", () => {
    for (const officer of officers) {
      expect(officer.provenance?.sourceStatus).toBe("BALANCE_TARGET");
      expect(officer.provenance?.confidence).toBe("LOW");
    }
  });

  it("rejects excess properties and out-of-range values at the schema boundary", () => {
    const decode = Schema.decodeUnknownResult(CampaignOfficerSchema);
    const base = { id: "o", nationId: "uk", name: "N", rank: "CAPTAIN", skill: 50 };
    expect(decode(base, { onExcessProperty: "error" })._tag).toBe("Success");
    const strict = { onExcessProperty: "error" } as const;
    expect(decode({ ...base, traits: ["bold"] }, strict)._tag).toBe("Failure");
    expect(decode({ ...base, traits: ["GUNNERY_EXPERT", "LOOSE_CANNON"] }, strict)._tag).toBe(
      "Success",
    );
    expect(decode({ ...base, traits: [] }, strict)._tag).toBe("Success");
    expect(decode({ ...base, traits: ["TIMID", "TIMID"] }, strict)._tag).toBe("Failure");
    expect(decode({ ...base, traits: ["AGGRESSIVE", "TIMID"] }, strict)._tag).toBe("Failure");
    expect(decode({ ...base, skill: 101 })._tag).toBe("Failure");
    expect(decode({ ...base, rank: "ADMIRAL" })._tag).toBe("Failure");
  });

  it("refuses a division commanded by an officer that is not authored", () => {
    const { collector: c } = compile((rows) => rows.filter((o) => o.id !== "off_uk_9"));
    expect(c.hasErrors).toBe(true);
    expect(c.all.map((d) => d.message).join("\n")).toContain("unknown officer 'off_uk_9'");
  });

  it("refuses a division commanded by another nation's officer", () => {
    const { collector: c } = compile((rows) =>
      rows.map((o) => (o.id === "off_uk_9" ? { ...o, nationId: "france" } : o)),
    );
    expect(c.hasErrors).toBe(true);
    expect(c.all.map((d) => d.message).join("\n")).toContain("of another nation");
  });
});
