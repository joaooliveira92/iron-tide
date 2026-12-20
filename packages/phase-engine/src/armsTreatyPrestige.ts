import { applyExplicitPrestigeRule } from "@bluewave/campaign";
import { SafeInt } from "@bluewave/contracts";
import { Result } from "effect";
import { prestigeChangedEvent } from "./events.js";
import type { PhaseContext } from "./pipeline.js";

export const TREATY_SCANDAL_REASON = "TREATY_SCANDAL" as const;

export function deductTreatyScandalPrestige(
  ctx: PhaseContext,
  nationId: string,
  amount: number,
): number {
  const nations = new Map(ctx.snapshot.read("nations"));
  const nation = nations.get(nationId);
  if (nation === undefined) return 0;
  const applied = applyExplicitPrestigeRule(
    Number(nation.prestige),
    ctx.snapshot.read("prestigeRules"),
    { kind: "FIXED_LOSS", amount: SafeInt(amount) },
  );
  if (Result.isFailure(applied)) return 0;
  const detail = applied.success;
  if (Number(detail.delta) === 0) return 0;
  nations.set(nationId, {
    ...nation,
    prestige: detail.after,
    prestigeLastChange: {
      reasonCode: TREATY_SCANDAL_REASON,
      before: detail.before,
      after: detail.after,
      delta: detail.delta,
      month: ctx.campaignMonth,
      appliedRule: detail.appliedRule,
      unclampedAfter: detail.unclampedAfter,
      bounds: detail.bounds,
    },
  });
  ctx.snapshot.write("nations", nations);
  ctx.eventLedger.append(
    prestigeChangedEvent(
      nationId,
      TREATY_SCANDAL_REASON,
      "FIXED_LOSS",
      { before: detail.before, after: detail.after, delta: detail.delta },
      ctx.snapshot.read("rulesetVersion"),
      ctx.nextSeq(),
      ctx.campaignMonth,
    ),
  );
  return -Number(detail.delta);
}
