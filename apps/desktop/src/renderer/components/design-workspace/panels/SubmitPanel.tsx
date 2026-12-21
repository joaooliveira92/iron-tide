import { useState } from "react";
import { useDesignPriceView } from "../design-price-view.js";
import { envelopeOf, stampCommand } from "../../../lib/command-envelope.js";
import { useBridge } from "../../../lib/bridge-context.js";
import { Alert } from "../../ui/alert.js";
import { Button } from "../../ui/button.js";
import { useCampaignRevision } from "../../../shell/CampaignShellContext.js";
import { usePresentationFormat } from "../../../shell/usePresentationFormat.js";
import { useDesignState } from "../DesignWorkspaceContext.js";
import { Panel } from "./Panel.js";
import { plural } from "../plural.js";
import {
  queuedLines,
  ReviewStep,
  reviewOf,
  studyPreviewLine,
  useStudyPreview,
} from "./submit-study.js";

export interface SubmitBlocker {
  readonly id: string;
  readonly text: string;
  readonly actionLabel: string;
  readonly onSelect: () => void;
}

export function rejectionLead(reason: string): string {
  switch (reason) {
    case "DESIGN_REJECTED":
      return "The game's own check found this design cannot be built:";
    case "INVALID_COMMAND_PAYLOAD":
      return "The design is incomplete and was not sent:";
    case "SESSION_NOT_FOUND":
      return "The campaign is no longer open. Reopen it from Campaign File and submit again.";
    case "IDEMPOTENCY_CONFLICT":
      return "A different design was already sent under this request. Submit again.";
    default:
      return `The design was not queued (${reason.replaceAll("_", " ").toLowerCase()}):`;
  }
}

export function SubmitPanel({
  sessionId,
  name,
  onNameChange,
  onRequestName,
  blockers = [],
}: {
  readonly sessionId: string;
  readonly name?: string;
  readonly onNameChange?: (name: string) => void;
  readonly onRequestName?: () => void;
  readonly blockers?: readonly SubmitBlocker[];
}) {
  const {
    draft,
    view: { valid },
  } = useDesignState();
  const revision = useCampaignRevision();
  const bridge = useBridge();
  const format = usePresentationFormat();
  const [ownName, setOwnName] = useState("");
  const className = name ?? ownName;
  const setClassName = onNameChange ?? setOwnName;
  const [result, setResult] = useState<{
    readonly tone: "ok" | "bad";
    readonly lines: readonly string[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [queuedKey, setQueuedKey] = useState<string | null>(null);
  const trimmedName = className.trim();
  const previewOutcome = useStudyPreview(bridge, sessionId, trimmedName, draft, valid);
  const preview = previewOutcome?.study;
  const priceView = useDesignPriceView();
  if (!bridge) return null;
  const key = `${revision ?? ""}|${className.trim()}|${JSON.stringify(draft)}`;
  const alreadyQueued = queuedKey === key;
  const canSubmit =
    valid && revision !== null && className.trim() !== "" && !busy && !alreadyQueued;
  const submit = async () => {
    if (revision === null) return;
    setBusy(true);
    try {
      const r = await bridge.campaign.execute("submitDesignCommand", {
        ...envelopeOf(sessionId, stampCommand("design", revision)),
        className: className.trim(),
        draft: draft as unknown as Record<string, unknown>,
      });
      if (r.outcome === "success") {
        setQueuedKey(key);
        setResult({
          tone: "ok",
          lines: queuedLines(className.trim(), r.value.study, format),
        });
      } else {
        setResult({
          tone: "bad",
          lines: [
            rejectionLead(r.reason),
            ...r.diagnostics,
            "Your design is unchanged on the board.",
          ],
        });
      }
    } catch (e) {
      setResult({
        tone: "bad",
        lines: [
          `The game could not be reached (${e instanceof Error ? e.message : String(e)}).`,
          "Your design is unchanged on the board; submit again.",
        ],
      });
    } finally {
      setBusy(false);
    }
  };
  const hostNamed = onNameChange !== undefined;
  return (
    <Panel title="Submit for construction">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          {hostNamed ? (
            <>
              <p className="text-xs text-muted-foreground">Class name</p>
              <p className="flex h-8 items-center text-sm font-medium">
                {className.trim() === "" ? "Not named yet" : className.trim()}
              </p>
            </>
          ) : (
            <>
              <label htmlFor="class-name" className="block text-xs text-muted-foreground">
                Class name
              </label>
              <input
                id="class-name"
                className="h-8 w-64 rounded-md border bg-background px-2 text-sm"
                value={className}
                maxLength={60}
                onChange={(e) => setClassName(e.target.value)}
              />
            </>
          )}
        </div>
        <Button onClick={() => void submit()} disabled={!canSubmit}>
          {busy ? "Submitting…" : alreadyQueued ? "Queued" : "Submit design"}
        </Button>
      </div>
      {valid && (
        <p className="text-xs text-muted-foreground" data-testid="study-preview">
          {studyPreviewLine(preview, priceView.unitsText, format)}
        </p>
      )}
      {valid && previewOutcome !== undefined && preview !== undefined && (
        <ReviewStep
          className={trimmedName}
          category={draft.requirement.category}
          study={preview}
          review={reviewOf(previewOutcome, preview)}
          format={format}
        />
      )}
      {!valid && (
        <div className="space-y-1.5 text-xs text-muted-foreground">
          <p>
            {blockers.length > 0
              ? `Submit is unavailable: ${plural(blockers.length, "blocking finding", undefined, undefined, format)} must be fixed first.`
              : "Submit is unavailable: resolve the blocking findings first."}
          </p>
          {blockers.length > 0 && (
            <ul className="space-y-1">
              {blockers.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-2">
                  <span className="text-foreground">{b.text}</span>
                  <Button variant="outline" size="sm" onClick={b.onSelect}>
                    {b.actionLabel}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {valid && className.trim() === "" && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          Name the class to submit it.
          {onRequestName !== undefined && (
            <Button variant="outline" size="sm" onClick={onRequestName}>
              Enter a class name
            </Button>
          )}
        </p>
      )}
      {result !== null && (
        <Alert role="status" variant={result.tone === "ok" ? "default" : "destructive"}>
          <ul>
            {result.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Alert>
      )}
    </Panel>
  );
}
