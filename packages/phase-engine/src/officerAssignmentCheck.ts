import {
  applyCommanderChange,
  DIVISION_MEMBERSHIP_CHANGE_INELIGIBLE,
  officerAssignmentRefusal,
  VACANT,
  type CampaignSnapshot,
  type OfficerAssignmentRefusal,
} from "@bluewave/campaign";
import type { AssignOfficerCommand, RelieveOfficerCommand } from "@bluewave/commands";
import type { FleetOfficerRules } from "@bluewave/content-schema";
import type { DiagnosticCollector } from "@bluewave/diagnostics";
import { divisionAssetsFor } from "./divisionCommands.js";

export function traitAccuracyFor(rules: FleetOfficerRules | undefined): {
  traitAccuracyBp?: Record<string, number>;
} {
  if (rules === undefined) return {};
  return {
    traitAccuracyBp: Object.fromEntries(
      Object.entries(rules.traitModifiers).map(([trait, modifier]) => [trait, modifier.accuracyBp]),
    ),
  };
}

export function officerRefusalFor(
  snapshot: CampaignSnapshot,
  nationId: string,
  divisionId: string,
  officerId: string,
  rules: FleetOfficerRules | undefined,
): OfficerAssignmentRefusal | undefined {
  if (rules === undefined) return undefined;
  const nation = snapshot["nations"].get(nationId);
  const division = nation?.["divisions"].find((d) => d["divisionId"] === divisionId);
  const officer = (nation?.["officers"] ?? []).find((o) => o["id"] === officerId);
  if (division === undefined || officer === undefined) return undefined;
  const flagship = divisionAssetsFor(snapshot, nationId, [division["flagshipShipId"]])[0];
  if (flagship === undefined) return undefined;
  return officerAssignmentRefusal(rules, {
    officerId,
    rank: officer["rank"],
    divisionId,
    flagshipType: flagship.shipType,
    shipCount: division["shipOrder"].length,
  });
}

export function applyOfficerCommand(
  currentSnapshot: CampaignSnapshot,
  body: AssignOfficerCommand | RelieveOfficerCommand,
  campaignMonth: string,
  collector: DiagnosticCollector,
  officerRules?: FleetOfficerRules,
): CampaignSnapshot {
  const nation = currentSnapshot["nations"].get(body["nationId"]);
  const idx = nation?.["divisions"].findIndex((d) => d["divisionId"] === body["divisionId"]) ?? -1;
  if (!nation || idx === -1) {
    collector.addError(
      DIVISION_MEMBERSHIP_CHANGE_INELIGIBLE,
      `Division ${body["divisionId"]} not found`,
      { stage: "command_collection" },
    );
    return currentSnapshot;
  }
  let commanderId = VACANT;
  if (body["type"] === "AssignOfficer") {
    const known = (nation["officers"] ?? []).some((o) => o["id"] === body["officerId"]);
    const elsewhere = nation["divisions"].some(
      (d) =>
        d["commanderOfficerId"] === body["officerId"] && d["divisionId"] !== body["divisionId"],
    );
    if (!known || elsewhere) {
      collector.addError(
        "INVALID_COMMAND_PAYLOAD",
        `Officer ${body["officerId"]} cannot be assigned to ${body["divisionId"]}`,
        { stage: "command_collection" },
      );
      return currentSnapshot;
    }
    const refusal = officerRefusalFor(
      currentSnapshot,
      body["nationId"],
      body["divisionId"],
      body["officerId"],
      officerRules,
    );
    if (refusal !== undefined) {
      collector.addError(refusal.code, refusal.message, {
        stage: "command_collection",
        entityId: refusal._tag,
      });
      return currentSnapshot;
    }
    commanderId = body["officerId"];
  }
  const divisions = [...nation["divisions"]];
  divisions[idx] = applyCommanderChange(divisions[idx]!, commanderId, campaignMonth).division;
  const nations = new Map(currentSnapshot["nations"]);
  nations.set(body["nationId"], { ...nation, divisions });
  return { ...currentSnapshot, nations };
}
