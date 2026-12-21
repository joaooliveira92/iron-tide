import { useState } from "react";
import { useLifecycle } from "../../../shell/useExternalSync.js";
import type { useBridge } from "../../../lib/bridge-context.js";
import type { PresentationFormat } from "../../../lib/presentation-format/index.js";
import { plural } from "../plural.js";
import { plainShipTypeName } from "../shipTypes.js";
import type {
  DesignStudyPreview,
  DesignStudyPreviewOutcome,
} from "../../../../shared/design-contract.js";

export function queuedLines(
  name: string,
  study: DesignStudyPreview | undefined,
  format: PresentationFormat,
): string[] {
  if (study === undefined)
    return [`Design queued. "${name}" joins the Design Catalog when the month is advanced.`];
  const lines = [
    `Design queued. Its design study starts when the month is advanced: ${plural(study.months, "month", undefined, undefined, format)} and ${plural(study.cost, "treasury unit", undefined, undefined, format)}, paid month by month.`,
  ];
  if (study.derived && study.baselineClassName !== null)
    lines.push(
      `A variant of ${study.baselineClassName}: the study is ${format.percent(study.discountBp, 0)} shorter and cheaper.`,
    );
  else if (study.failedCriteria.length > 0)
    lines.push(
      `Too different from the earlier "${name}" design to be a variant (${study.failedCriteria
        .map((c) =>
          c
            .replace(/^DERIVED_DESIGN_/, "")
            .replaceAll("_", " ")
            .toLowerCase(),
        )
        .join(", ")}), so it starts a new design family at the full study cost.`,
    );
  lines.push(
    `"${name}" joins the Design Catalog when the study is done. A month without the money makes no progress.`,
  );
  return lines;
}

export function studyPreviewLine(
  study: DesignStudyPreview | undefined,
  unitsText: string,
  format: PresentationFormat,
): string {
  if (study === undefined)
    return `Charged to the treasury when ordered: ${unitsText}. Name the class to see its design study.`;
  return `Design study before this can be ordered: ${plural(study.months, "month", undefined, undefined, format)} and ${plural(study.cost, "treasury unit", undefined, undefined, format)}${study.derived ? `, ${format.percent(study.discountBp, 0)} less as a variant of ${study.baselineClassName ?? "an earlier class"}` : ""}. Build cost ${unitsText}.`;
}

export function useStudyPreview(
  bridge: ReturnType<typeof useBridge>,
  sessionId: string,
  className: string,
  draft: unknown,
  valid: boolean,
): DesignStudyPreviewOutcome | undefined {
  const [outcome, setOutcome] = useState<DesignStudyPreviewOutcome | undefined>(undefined);
  useLifecycle(() => {
    if (!bridge || !valid || className === "") {
      setOutcome(undefined);
      return;
    }
    let current = true;
    void bridge.campaign
      .execute("previewDesignStudy", {
        sessionId,
        className,
        draft: draft as Record<string, unknown>,
      })
      .then((r) => {
        if (current) setOutcome(r.outcome === "success" ? r.value : undefined);
      })
      .catch(() => {
        if (current) setOutcome(undefined);
      });
    return () => {
      current = false;
    };
  }, [bridge, sessionId, className, draft, valid]);
  return outcome;
}

export type Affordability = "affordable" | "tight" | "unaffordable";

export interface StudyReview {
  readonly monthlyPayment: number;
  readonly freeTreasury: number | null;
  readonly after: number | null;
  readonly affordability: Affordability | null;
}

export function reviewOf(
  outcome: DesignStudyPreviewOutcome,
  study: DesignStudyPreview,
): StudyReview {
  const monthlyPayment = Math.ceil(study.cost / Math.max(1, study.months));
  const free = outcome.freeTreasury ?? null;
  const affordability: Affordability | null =
    free === null || outcome.affordable === undefined
      ? null
      : !outcome.affordable
        ? "unaffordable"
        : study.cost > free
          ? "tight"
          : "affordable";
  return {
    monthlyPayment,
    freeTreasury: free,
    after: free === null ? null : free - study.cost,
    affordability,
  };
}

export function affordabilityLine(
  review: StudyReview,
  study: DesignStudyPreview,
  format: PresentationFormat,
): string | null {
  const payment = format.count(review.monthlyPayment);
  switch (review.affordability) {
    case null:
      return null;
    case "affordable":
      return "The treasury covers the whole study.";
    case "tight":
      return `The treasury covers the first payment of ${payment} but not the whole study (${format.count(study.cost)}). Later months depend on income. A month without the money makes no progress.`;
    case "unaffordable":
      return `The treasury cannot pay the first monthly payment of ${payment} this month. The study makes no progress until it can. You can still submit.`;
  }
}

export function ReviewStep({
  className,
  category,
  study,
  review,
  format,
}: {
  readonly className: string;
  readonly category: string;
  readonly study: DesignStudyPreview;
  readonly review: StudyReview;
  readonly format: PresentationFormat;
}) {
  const message = affordabilityLine(review, study, format);
  const rows: Array<readonly [string, string]> = [
    ["Class", className],
    ["Type", plainShipTypeName(category)],
    ["Study length", plural(study.months, "month", undefined, undefined, format)],
    ["Study cost", plural(study.cost, "treasury unit", undefined, undefined, format)],
    [
      "Monthly payments",
      `${plural(review.monthlyPayment, "treasury unit", undefined, undefined, format)} a month for ${plural(study.months, "month", undefined, undefined, format)}`,
    ],
    ...(review.freeTreasury === null
      ? []
      : ([
          ["Treasury now", format.count(review.freeTreasury)],
          ["After the whole study", format.count(review.after ?? 0)],
        ] as const)),
    ...(study.derived && study.baselineClassName !== null
      ? ([
          [
            "Variant discount",
            `A variant of ${study.baselineClassName}: ${format.percent(study.discountBp, 0)} shorter and cheaper`,
          ],
        ] as const)
      : []),
  ];
  return (
    <section
      aria-label="Review before submitting"
      data-testid="submit-review"
      className="space-y-2"
    >
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {message !== null && (
        <p
          data-testid="affordability"
          className={
            review.affordability === "affordable"
              ? "text-xs text-muted-foreground"
              : "text-xs text-amber-600"
          }
        >
          {message}
        </p>
      )}
    </section>
  );
}
