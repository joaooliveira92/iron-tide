import type {
  DeclineCounterEntry,
  InvasionResult,
  InvasionTarget,
  PeaceOffer,
  WarScoreStamp,
  WarState,
} from "@bluewave/campaign";

function fields<T>() {
  return <U extends readonly (keyof T)[]>(
    ...keys: U &
      (Exclude<keyof T, U[number]> extends never ? unknown : never) &
      (Exclude<U[number], keyof T> extends never ? unknown : never)
  ): U => keys;
}

export const WAR_STATE_FIELDS = fields<WarState>()(
  "wars",
  "battles",
  "participantMemberships",
  "blockadeState",
  "battleManifests",
  "declinedBattles",
  "declineCounters",
  "peaceOffers",
  "invasionTargets",
  "invasionResults",
  "warScoreStamps",
);

export const WAR_RECORD_FIELDS = {
  DeclineCounterEntry: fields<DeclineCounterEntry>()(
    "key",
    "nationId",
    "lastWarId",
    "count",
    "decayAnchorMonth",
  ),
  PeaceOffer: fields<PeaceOffer>()(
    "warId",
    "proposerId",
    "targetId",
    "month",
    "term",
    "reasonCode",
  ),
} as const;

function copyFields<T extends object>(source: T, keys: readonly (keyof T)[]): T {
  const out: Partial<T> = {};
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(source, key)) out[key] = source[key];
  }
  return out as T;
}

export function cloneDeclineCounters(
  entries: readonly DeclineCounterEntry[] | undefined,
): DeclineCounterEntry[] | undefined {
  return entries?.map((entry) => copyFields(entry, WAR_RECORD_FIELDS.DeclineCounterEntry));
}

export function cloneInvasionTargets(
  targets: readonly InvasionTarget[] | undefined,
): InvasionTarget[] | undefined {
  return targets?.map((target) => ({ ...target }));
}

export function cloneWarScoreStamps(
  stamps: readonly WarScoreStamp[] | undefined,
): WarScoreStamp[] | undefined {
  return stamps?.map((stamp) => ({ ...stamp }));
}

export function cloneInvasionResults(
  results: readonly InvasionResult[] | undefined,
): InvasionResult[] | undefined {
  return results?.map((result) => ({
    ...result,
    ...(result.transferredPossessionIds === undefined
      ? {}
      : { transferredPossessionIds: [...result.transferredPossessionIds] }),
  }));
}

export function clonePeaceOffers(
  offers: readonly PeaceOffer[] | undefined,
): PeaceOffer[] | undefined {
  return offers?.map((offer) => ({
    ...copyFields(offer, WAR_RECORD_FIELDS.PeaceOffer),
    term: { ...offer.term },
  }));
}

export const WAR_OPTIONAL_RECORD_CLONES = {
  declineCounters: (entries: unknown) =>
    cloneDeclineCounters(entries as DeclineCounterEntry[] | undefined),
  peaceOffers: (offers: unknown) => clonePeaceOffers(offers as PeaceOffer[] | undefined),
  invasionTargets: (targets: unknown) =>
    cloneInvasionTargets(targets as InvasionTarget[] | undefined),
  invasionResults: (results: unknown) =>
    cloneInvasionResults(results as InvasionResult[] | undefined),
  warScoreStamps: (stamps: unknown) => cloneWarScoreStamps(stamps as WarScoreStamp[] | undefined),
};
