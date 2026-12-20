import { decodeEventResolutionRules } from "@bluewave/content-schema";
import type { DiagnosticCollector } from "@bluewave/diagnostics";

export interface EventNationGateSource {
  readonly id: string;
  readonly gates: { readonly nationIds?: readonly string[] };
}

export interface UnknownEventNation {
  readonly eventId: string;
  readonly nationId: string;
}

export function unknownEventNations(
  events: readonly EventNationGateSource[],
  knownNationIds: ReadonlySet<string>,
): readonly UnknownEventNation[] {
  if (knownNationIds.size === 0) return [];
  return events.flatMap((event) =>
    (event.gates.nationIds ?? [])
      .filter((nationId) => !knownNationIds.has(nationId))
      .map((nationId) => ({ eventId: event.id, nationId })),
  );
}

function validateEventNationGates(
  events: readonly unknown[],
  countries: readonly unknown[],
  collector: DiagnosticCollector,
): void {
  const known = new Set(
    countries.flatMap((country) => {
      const id = (country as Record<string, unknown>)["id"];
      return typeof id === "string" ? [id] : [];
    }),
  );
  for (const { eventId, nationId } of unknownEventNations(
    events as readonly EventNationGateSource[],
    known,
  )) {
    collector.addError(
      "EVENT_NATION_UNKNOWN",
      `Event '${eventId}' gates on nation '${nationId}' that no country defines`,
      {
        stage: "validate",
        entityId: eventId,
        remediation: "Use a country id from the pack or remove the gate",
      },
    );
  }
}

export function validateEventResolutionRules(
  rulesets: readonly unknown[],
  events: readonly unknown[],
  collector: DiagnosticCollector,
  countries: readonly unknown[],
): void {
  validateEventNationGates(events, countries, collector);
  const carriers = rulesets.filter(
    (ruleset) => (ruleset as Record<string, unknown>)["eventResolution"] !== undefined,
  );
  if (carriers.length > 1)
    collector.addError(
      "EVENT_RESOLUTION_RULES_AMBIGUOUS",
      `More than one ruleset carries an eventResolution section (${carriers.map((r) => String((r as Record<string, unknown>)["id"])).join(", ")}); exactly one may`,
      { stage: "validate" },
    );
  if (carriers.length === 0 && events.length > 0)
    collector.addError(
      "EVENT_RESOLUTION_RULES_MISSING",
      "The pack authors events but no ruleset carries an eventResolution section",
      {
        stage: "validate",
        remediation:
          "Author the eventResolution section (default answer delay and AI stance weights) in a ruleset, or remove the events",
      },
    );
  for (const ruleset of rulesets) {
    const record = ruleset as Record<string, unknown>;
    if (record["eventResolution"] === undefined) continue;
    const rulesetId = String(record["id"]);
    const decoded = decodeEventResolutionRules(record["eventResolution"]);
    if (decoded.ok) continue;
    collector.addError(
      "EVENT_RESOLUTION_RULES_INVALID",
      `Ruleset '${rulesetId}' eventResolution section is invalid at '${decoded.field}': ${decoded.message}`,
      {
        stage: "validate",
        entityId: rulesetId,
        remediation: `Author every eventResolution value in ruleset '${rulesetId}', or remove the section and the events`,
      },
    );
  }
}
