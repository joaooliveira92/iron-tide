import type { CampaignSnapshot } from "@bluewave/campaign";
import type {
  CancelInvasionTargetCommand,
  CommandBody,
  CommandEnvelope,
  RepudiateTreatyCommand,
  SelectInvasionTargetCommand,
} from "./envelope.js";
import type { LifecycleStepResult } from "./types.js";
import { rejectValidation } from "./validation.js";

export function isInvasionCommand(type: string): boolean {
  return (
    type === "SelectInvasionTarget" || type === "CancelInvasionTarget" || type === "RepudiateTreaty"
  );
}

export function validateInvasionTarget(
  envelope: CommandEnvelope<CommandBody>,
  snapshot: CampaignSnapshot,
): LifecycleStepResult {
  const body = envelope.body as
    | SelectInvasionTargetCommand
    | CancelInvasionTargetCommand
    | RepudiateTreatyCommand;
  if (!snapshot["nations"].has(body.nationId))
    return rejectValidation(
      envelope,
      snapshot,
      "NATION_NOT_FOUND",
      `Nation ${String(body.nationId)} not found`,
    );
  if (body.type === "RepudiateTreaty") return { ok: true };
  if (typeof body.warId !== "string" || body.warId.length === 0)
    return rejectValidation(
      envelope,
      snapshot,
      "INVALID_COMMAND_PAYLOAD",
      "warId must be a non-empty string",
    );
  if (
    body.type === "SelectInvasionTarget" &&
    (typeof body.areaId !== "string" || body.areaId.length === 0)
  )
    return rejectValidation(
      envelope,
      snapshot,
      "INVALID_COMMAND_PAYLOAD",
      "areaId must be a non-empty string",
    );
  return { ok: true };
}
