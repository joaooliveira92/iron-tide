import { SafeInt } from "@bluewave/contracts";
import type { DomainEventEnvelope } from "@bluewave/events";
import { CURRENT_VERSION } from "./events.js";

function envelope(
  eventId: string,
  aggregateId: string,
  eventType: "TreatyRatified" | "TreatyBreachExposed" | "TreatyEnded",
  body: DomainEventEnvelope["body"],
  seq: SafeInt,
  campaignMonth: string,
): DomainEventEnvelope {
  return {
    eventId,
    version: CURRENT_VERSION,
    aggregateType: "politics",
    aggregateId,
    eventType,
    timestamp: `${campaignMonth}-01T00:00:00.000Z`,
    body,
    sequenceNumber: seq,
  };
}

export function treatyRatifiedEvent(
  signedMonth: string,
  expiresMonth: string,
  signatories: readonly string[],
  cancelledProjectCount: number,
  seq: SafeInt,
): DomainEventEnvelope {
  return envelope(
    `TreatyRatified-${signedMonth}-${String(seq)}`,
    "arms-treaty",
    "TreatyRatified",
    {
      kind: "TreatyRatified",
      signedMonth,
      expiresMonth,
      signatories: [...signatories],
      cancelledProjectCount: SafeInt(cancelledProjectCount),
    },
    seq,
    signedMonth,
  );
}

export function treatyBreachExposedEvent(
  nationId: string,
  month: string,
  chanceBp: number,
  tensionRaised: number,
  prestigeLost: number,
  seq: SafeInt,
): DomainEventEnvelope {
  return envelope(
    `TreatyBreachExposed-${nationId}-${String(seq)}`,
    nationId,
    "TreatyBreachExposed",
    {
      kind: "TreatyBreachExposed",
      nationId,
      month,
      chanceBp: SafeInt(chanceBp),
      tensionRaised: SafeInt(tensionRaised),
      prestigeLost: SafeInt(prestigeLost),
    },
    seq,
    month,
  );
}

export function treatyEndedEvent(
  month: string,
  reason: "EXPIRED" | "WAR" | "REPUDIATED",
  seq: SafeInt,
): DomainEventEnvelope {
  return envelope(
    `TreatyEnded-${month}-${String(seq)}`,
    "arms-treaty",
    "TreatyEnded",
    { kind: "TreatyEnded", month, reason, rearmamentAlert: true },
    seq,
    month,
  );
}
