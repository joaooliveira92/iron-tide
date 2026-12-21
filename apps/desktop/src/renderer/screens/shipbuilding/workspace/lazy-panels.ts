import { lazy } from "react";

export const RebuildPanel = lazy(() =>
  import("../../../components/design-workspace/panels/RebuildPanel.js").then((m) => ({
    default: m.RebuildPanel,
  })),
);
export const RevisionPanel = lazy(() =>
  import("../../../components/design-workspace/panels/RevisionPanel.js").then((m) => ({
    default: m.RevisionPanel,
  })),
);
export const SubmitPanel = lazy(() =>
  import("../../../components/design-workspace/panels/SubmitPanel.js").then((m) => ({
    default: m.SubmitPanel,
  })),
);
