// The baseline level (PQCMM Level 0) is established by reporting, not by a
// conclusion: its criteria are statements about the subject. The tool never
// sets them on the assessor's behalf. Each one counts when the input it
// stands for has been given, and until then the tool names what is missing.
import { emptyCriterionProgress } from "../../assessment-engine/methodologies/cumulativeGates";
import type { AssessmentProfileData } from "../../assessment-engine/types";
import { passingStatuses, subjectOutstanding } from "./assessmentView";
import { openItemsThroughLevel, type OpenItem } from "./walkthrough";
import type {
  EvidenceAssessmentRecord,
  EvidenceCriterion,
  EvidenceModelData,
} from "./types";

type Model = Pick<EvidenceModelData, "levels" | "scoring">;
type Record_ = Pick<
  EvidenceAssessmentRecord,
  "subject" | "criterionProgress" | "questionProgress" | "evidenceFiles"
>;

/** Where a baseline criterion's input is given. */
export type BaselineSource = "subject" | "statement";

export interface BaselineItem {
  criterion: EvidenceCriterion;
  source: BaselineSource;
  established: boolean;
  /** What is still missing, each thing named. */
  missing: string[];
}

export interface BaselineReport {
  level: number;
  items: BaselineItem[];
  established: boolean;
}

export const baselineLevelNumber = (
  model: Model,
  profile: AssessmentProfileData,
): number => {
  const configured = profile.runtime.methodology.parameters?.baselineLevel;
  return typeof configured === "number"
    ? configured
    : model.scoring.minimumLevel;
};

// REPORTED-BASELINE DEFAULT. The profile does not yet say which input
// establishes which baseline criterion (proposed key:
// runtime.methodology.parameters.baselineReporting, a map from criterion id
// to "subject" or "statement"). Until it does, this is the one place that
// decides: the first baseline criterion is the identification of the
// subject, given on the Subject tab; every further one is a statement the
// subject's owner gives in their own words.
const baselineSource = (index: number): BaselineSource =>
  index === 0 ? "subject" : "statement";

export const baselineReport = (
  model: Model,
  profile: AssessmentProfileData,
  record: Record_,
): BaselineReport | null => {
  const level = baselineLevelNumber(model, profile);
  const baseline = model.levels.find((item) => item.number === level);
  if (!baseline) return null;
  const subjectMissing = subjectOutstanding(profile, record.subject);
  const items = baseline.criteria.items.map((criterion, index) => {
    const source = baselineSource(index);
    const statement =
      record.criterionProgress[criterion.id]?.evidenceStatement.trim() ?? "";
    let missing: string[] = [];
    if (source === "subject") missing = subjectMissing;
    else if (!statement) missing = ["Statement"];
    return { criterion, source, established: missing.length === 0, missing };
  });
  return {
    level,
    items,
    established: items.every((item) => item.established),
  };
};

/**
 * The record with each baseline criterion's status following what has been
 * reported: the passing status once its input is given, not assessed until
 * then. A preset or imported status at the baseline is overwritten, so the
 * score, the export and the report only ever show a reported baseline.
 * Returns the same record when nothing changes.
 */
export const withReportedBaseline = <Stored extends Record_>(
  model: Model,
  profile: AssessmentProfileData,
  record: Stored,
): Stored => {
  const report = baselineReport(model, profile, record);
  if (!report) return record;
  const passing = passingStatuses(profile)[0] ?? "met";
  let criterionProgress = record.criterionProgress;
  for (const item of report.items) {
    const current = criterionProgress[item.criterion.id];
    const status = item.established ? passing : "not-assessed";
    if ((current?.status ?? "not-assessed") === status) continue;
    criterionProgress = {
      ...criterionProgress,
      [item.criterion.id]: {
        ...(current ?? emptyCriterionProgress()),
        status,
      },
    };
  }
  return criterionProgress === record.criterionProgress
    ? record
    : { ...record, criterionProgress };
};

/**
 * Everything still open before `targetLevel` is established, as one list.
 * At the baseline the items are the reported inputs that are missing;
 * above it they are the open items of the walkthrough.
 */
export const openItemsForLevel = (
  model: Model,
  record: Record_,
  profile: AssessmentProfileData,
  targetLevel: number,
): OpenItem[] => {
  const report = baselineReport(model, profile, record);
  if (!report || targetLevel > report.level) {
    return openItemsThroughLevel(model, record, profile, targetLevel);
  }
  return report.items.flatMap((item) =>
    item.missing.map((name): OpenItem => ({
      level: report.level,
      criterionId: item.criterion.id,
      kind: item.source === "subject" ? "field" : "criterion-evidence",
      label: item.source === "subject" ? `Subject: ${name}` : name,
    })),
  );
};
