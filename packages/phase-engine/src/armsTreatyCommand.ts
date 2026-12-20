import type { CommandBody, RepudiateTreatyCommand } from "@bluewave/commands";
import { endActiveTreaty } from "./armsTreatyMonth.js";
import type { PhaseContext } from "./pipeline.js";

export const ARMS_TREATY_DORMANT = "ARMS_TREATY_DORMANT" as const;
export const TREATY_NOT_ACTIVE = "TREATY_NOT_ACTIVE" as const;
export const TREATY_NOT_SIGNATORY = "TREATY_NOT_SIGNATORY" as const;

export function applyRepudiateTreatyCommand(ctx: PhaseContext, body: CommandBody): boolean {
  if (body["type"] !== "RepudiateTreaty") return false;
  const command = body as RepudiateTreatyCommand;
  const refuse = (code: string, message: string) =>
    ctx.collector.addError(code, message, {
      stage: "command-collection",
      entityId: command.nationId,
    });
  if (ctx.engineOptions?.armsTreaty === undefined) {
    refuse(ARMS_TREATY_DORMANT, "Arms treaties are not available: the section is not authored");
    return true;
  }
  const treaty = ctx.snapshot.read("politics").activeTreaty;
  if (treaty === undefined || treaty.status !== "ACTIVE") {
    refuse(TREATY_NOT_ACTIVE, "No arms treaty is in force");
    return true;
  }
  if (!treaty.signatories.includes(command.nationId)) {
    refuse(TREATY_NOT_SIGNATORY, `Nation ${command.nationId} did not sign the arms treaty`);
    return true;
  }
  endActiveTreaty(ctx, treaty, "REPUDIATED");
  return true;
}
