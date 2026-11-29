import type React from "react";
import type { AssessmentProfileData } from "../../assessment-engine/types";
import { Assessment } from "./Assessment";
import { EvidenceAssessment } from "../EvidenceAssessment/EvidenceAssessment";

/** What the widget hands to the component that owns an assessment. */
export interface AssessmentViewProps {
  src: string | null;
  references: string | null;
  modes?: string | null;
  profile: AssessmentProfileData;
  modelVersion?: string | null;
}

// One entry per methodology: the component that owns its record and fills
// the shell (tabs, panel, rail) for it. Keyed on the profile's scoring
// strategy, the same key the scoring registry uses.
const VIEWS: Record<string, React.ComponentType<AssessmentViewProps>> = {
  "weighted-average": Assessment,
  "cumulative-gates": EvidenceAssessment,
};

export const assessmentViewFor = (methodology: {
  strategy: string;
}): React.ComponentType<AssessmentViewProps> | undefined =>
  VIEWS[methodology.strategy];
