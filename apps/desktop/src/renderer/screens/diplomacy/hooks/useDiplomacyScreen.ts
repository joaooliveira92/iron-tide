import type { SubmarinePolicy } from "@bluewave/campaign";
import type { DiplomacyPeaceTermRef } from "@bluewave/campaign-engine";
import { useCallback, useRef } from "react";
import { envelopeOf } from "../../../lib/command-envelope.js";
import { useBridge } from "../../../lib/bridge-context.js";
import { loadThroughBridge } from "../../../lib/bridge-read.js";

import type {
  DiplomacyCommandOutcome,
  DiplomacyScreenProjection,
} from "../../../../shared/diplomacy-contract.js";
import { useCommandScreenWorkflow } from "../../../lib/command-screen-workflow.js";
import { useCampaignRevision } from "../../../shell/CampaignShellContext.js";
import type { DiplomacyScreenState } from "../diplomacy-screen-state.js";
import {
  diplomacyBeginAction,
  diplomacyBeginPeace,
  diplomacyBeginPeaceTerms,
  diplomacyBeginPolicy,
  diplomacyBeginInvasion,
  diplomacyBeginSubmit,
  diplomacyClearDraft,
  diplomacyDraftToCommand,
  diplomacyLoadSuccess,
  diplomacySetBlockadeArea,
  diplomacySubmitRejected,
  diplomacySubmitSuccess,
  diplomacyTransportFailure,
  initialDiplomacyScreenState,
  type DiplomacyActionKind,
} from "../diplomacy-screen-state.js";

export interface UseDiplomacyScreenReturn {
  readonly state: DiplomacyScreenState;
  readonly loadError: string | null;
  readonly setRowAction: (partnerNationId: string, kind: DiplomacyActionKind) => void;
  readonly setSubmarinePolicy: (policy: SubmarinePolicy) => void;
  readonly setInvasionTarget: (warId: string, areaId: string | null) => void;
  readonly setPeaceAction: (warId: string) => void;
  readonly setPeaceTerms: (warId: string, term: DiplomacyPeaceTermRef) => void;
  readonly setBlockadeArea: (areaId: string) => void;
  readonly clearDraft: () => void;
  readonly submit: () => void;
  readonly reload: () => Promise<void>;
  readonly canSubmit: boolean;
}

export function useDiplomacyScreen(sessionId: string): UseDiplomacyScreenReturn {
  const bridge = useBridge();
  const campaignRevision = useCampaignRevision();
  const workflow = useCommandScreenWorkflow<
    DiplomacyScreenState,
    DiplomacyScreenProjection,
    DiplomacyCommandOutcome
  >(
    {
      initialState: initialDiplomacyScreenState,
      load: () =>
        loadThroughBridge(bridge, (b) => b.campaign.execute("inspectDiplomacyScreen", sessionId)),
      project: (_state, projection) => diplomacyLoadSuccess(projection),
      begin: (state, pending) => diplomacyBeginSubmit(state, pending.transportRequestId),
      reject: diplomacySubmitRejected,
      transportFailure: diplomacyTransportFailure,
      accept: diplomacySubmitSuccess,
      requiresRefresh: (state) => state.kind === "rejected-with-revision",
    },
    { refreshKey: campaignRevision },
  );
  const { state, execute, loadScreen, updateState } = workflow;
  const stateRef = useRef(state);
  stateRef.current = state;

  const setRowAction = useCallback(
    (partnerNationId: string, kind: DiplomacyActionKind) => {
      updateState((current) => diplomacyBeginAction(current, partnerNationId, kind));
    },
    [updateState],
  );

  const setSubmarinePolicy = useCallback(
    (policy: SubmarinePolicy) => {
      updateState((current) => diplomacyBeginPolicy(current, policy));
    },
    [updateState],
  );

  const setInvasionTarget = useCallback(
    (warId: string, areaId: string | null) => {
      updateState((current) => diplomacyBeginInvasion(current, warId, areaId));
    },
    [updateState],
  );

  const setPeaceAction = useCallback(
    (warId: string) => {
      updateState((current) => {
        if (current.kind !== "loaded" && current.kind !== "submitted") return current;
        const war = current.projection.wars.find((w) => w.warId === warId);
        if (!war) return current;
        return diplomacyBeginPeace(current, war);
      });
    },
    [updateState],
  );

  const setPeaceTerms = useCallback(
    (warId: string, term: DiplomacyPeaceTermRef) => {
      updateState((current) => {
        if (current.kind !== "loaded" && current.kind !== "submitted") return current;
        const war = current.projection.wars.find((w) => w.warId === warId);
        if (!war) return current;
        return diplomacyBeginPeaceTerms(current, war, term);
      });
    },
    [updateState],
  );

  const setBlockadeArea = useCallback(
    (areaId: string) => {
      updateState((current) => diplomacySetBlockadeArea(current, areaId));
    },
    [updateState],
  );

  const clearDraft = useCallback(() => {
    updateState((current) => diplomacyClearDraft(current));
  }, [updateState]);

  const submit = useCallback(() => {
    const current = stateRef.current;
    if (current.kind !== "loaded" && current.kind !== "submitted") return;
    const draft = current.draftCommand;
    if (!draft || !bridge) return;
    const command = diplomacyDraftToCommand(draft);
    if (command === null) return;
    void execute("submit", (stamp) =>
      bridge.campaign.execute("submitDiplomacyCommand", {
        ...envelopeOf(sessionId, stamp),
        command,
      }),
    );
  }, [bridge, execute, sessionId]);

  const canSubmit =
    state.kind === "loaded" &&
    state.draftCommand !== null &&
    diplomacyDraftToCommand(state.draftCommand) !== null;

  return {
    state,
    loadError: workflow.loadError,
    setRowAction,
    setSubmarinePolicy,
    setInvasionTarget,
    setPeaceAction,
    setPeaceTerms,
    setBlockadeArea,
    clearDraft,
    submit,
    reload: loadScreen,
    canSubmit,
  };
}
