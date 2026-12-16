import type { DeclineCounterEntry, DeclinedBattleRecord } from "./declineRecords.js";
import type { InvasionTarget } from "./invasionTarget.js";
import type { PeaceOffer } from "./peaceOffer.js";
import type { WarScoreStamp } from "./warScoreStamp.js";

export interface WarOptionalRecords {
  declinedBattles?: DeclinedBattleRecord[];
  declineCounters?: DeclineCounterEntry[];
  peaceOffers?: PeaceOffer[];
  invasionTargets?: InvasionTarget[];
  warScoreStamps?: WarScoreStamp[];
}
