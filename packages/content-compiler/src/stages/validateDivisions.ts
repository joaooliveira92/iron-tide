type RefReporter = (
  key: "divisions",
  idField: string,
  entityId: string,
  fieldPath: string,
  message: string,
) => void;

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function validateDivisionReferences(
  campaign: Readonly<Record<string, readonly unknown[] | undefined>>,
  ref: RefReporter,
): void {
  const divisions = campaign["divisions"] ?? [];
  const officerNation = new Map<string, string>();
  for (const item of campaign["officers"] ?? []) {
    const officer = item as Record<string, unknown>;
    officerNation.set(stringValue(officer["id"]), stringValue(officer["nationId"]));
  }
  if (officerNation.size > 0) {
    for (const item of divisions) {
      const division = item as Record<string, unknown>;
      const commanderId = stringValue(division["commanderOfficerId"]);
      if (commanderId === "") continue;
      const divisionId = stringValue(division["id"]);
      const owner = officerNation.get(commanderId);
      if (owner === undefined) {
        ref(
          "divisions",
          "id",
          divisionId,
          "commanderOfficerId",
          `Division '${divisionId}' references unknown officer '${commanderId}'`,
        );
      } else if (owner !== stringValue(division["nationId"])) {
        ref(
          "divisions",
          "id",
          divisionId,
          "commanderOfficerId",
          `Division '${divisionId}' is commanded by officer '${commanderId}' of another nation`,
        );
      }
    }
  }
  if (divisions.length > 0) {
    const shipLocation = new Map<string, { nationId: string; areaId: string }>();
    for (const item of campaign["fleets"] ?? []) {
      const fleet = item as Record<string, unknown>;
      const areaId = stringValue(fleet["locationAreaId"]);
      const fleetNationId = stringValue(fleet["nationId"]);
      for (const ship of Array.isArray(fleet["ships"]) ? (fleet["ships"] as unknown[]) : []) {
        const shipId = stringValue((ship as Record<string, unknown>)["id"]);
        if (shipId !== "") shipLocation.set(shipId, { nationId: fleetNationId, areaId });
      }
    }
    for (const item of divisions) {
      const division = item as Record<string, unknown>;
      const divisionId = stringValue(division["id"]);
      const nationId = stringValue(division["nationId"]);
      const shipOrder = Array.isArray(division["shipOrder"])
        ? (division["shipOrder"] as unknown[])
        : [];
      const areas = new Set<string>();
      for (const shipId of shipOrder) {
        if (typeof shipId !== "string") continue;
        const located = shipLocation.get(shipId);
        if (located === undefined) {
          ref(
            "divisions",
            "id",
            divisionId,
            "shipOrder",
            `Division '${divisionId}' references unknown ship '${shipId}'`,
          );
          continue;
        }
        if (located.nationId !== nationId) {
          ref(
            "divisions",
            "id",
            divisionId,
            "shipOrder",
            `Division '${divisionId}' includes ship '${shipId}' of another nation`,
          );
        }
        areas.add(located.areaId);
      }
      if (areas.size > 1) {
        ref(
          "divisions",
          "id",
          divisionId,
          "shipOrder",
          `Division '${divisionId}' ships are not co-located (${[...areas].join(", ")})`,
        );
      }
    }
  }
}
