// The baseline level (PQCMM Level 0) is established by reporting, not by a
// conclusion: its criteria are statements about the subject. The tool never
// sets them on the assessor's behalf. Each one counts when the input it
// stands for has been given, and until then the tool names what is missing.
import { emptyCriterionProgress } from "../../assessment-engine/methodologies/cumulativeGates";
import type { AssessmentProfileData } from "../../assessment-engine/types";
import { passingStatuses, subjectOutstanding } from "./assessmentView";
import type { MaturityGateLevel } from "../../assessment-engine/visualizations/maturityGates";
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
  missing: BaselineMissing[];
}

export interface BaselineMissing {
  label: string;
  /** The subject field that closes it, when it is one. */
  fieldKey?: string;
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

// REPORTED-BASELINE DEFAULT. This block is the one place that decides
// whether a model's baseline is reported and which input stands for which
// criterion. The profile has no key for either yet (proposed:
// runtime.methodology.parameters.baselineReporting, a map from criterion id
// to "subject" or "statement").
//
// Whether: only when the profile itself says the baseline is not the
// assessor's conclusion, by giving it a preset (defaultBaselineStatus), and
// no baseline criterion in the model depends on an assessment question.
// PQCMM 1.1.0 meets both. PQCMM 1.0.1 has no preset: its Level 0 criteria
// are claims about the product, so they stay ordinary conclusions.
//
// Which: the first baseline criterion is the identification of the subject,
// given on the Subject tab; every further one is a statement the subject's
// owner gives in their own words.
const reportsBaseline = (
  profile: AssessmentProfileData,
  criteria: EvidenceCriterion[],
): boolean =>
  typeof profile.runtime.methodology.parameters?.defaultBaselineStatus ===
    "string" &&
  criteria.every(
    (criterion) => (criterion.assessmentQuestionIds ?? []).length === 0,
  );
const baselineSource = (index: number): BaselineSource =>
  index === 0 ? "subject" : "statement";

/** Each thing the subject still needs, with the field that closes it. */
const subjectMissing = (
  profile: AssessmentProfileData,
  subject: Record<string, string>,
): BaselineMissing[] =>
  subjectOutstanding(profile, subject).map((label) => {
    const field = profile.runtime.subjectFields.find(
      (candidate) =>
        candidate.label === label || `a valid ${candidate.label}` === label,
    );
    if (field) return { label, fieldKey: field.key };
    const rule = (profile.runtime.subjectRules ?? []).find(
      (candidate) =>
        candidate.message === label ||
        profile.runtime.subjectGroups?.some(
          (group) =>
            group.label === label &&
            candidate.fields.every((key) => group.fields.includes(key)),
        ),
    );
    return { label, fieldKey: rule?.fields[0] };
  });

/**
 * How the reported baseline stands, or null when this model's baseline is
 * concluded like any other level.
 */
export const baselineReport = (
  model: Model,
  profile: AssessmentProfileData,
  record: Record_,
): BaselineReport | null => {
  const level = baselineLevelNumber(model, profile);
  const baseline = model.levels.find((item) => item.number === level);
  if (!baseline || !reportsBaseline(profile, baseline.criteria.items)) {
    return null;
  }
  const passing = passingStatuses(profile);
  const statuses = profile.runtime.criterion?.statuses ?? [];
  const subject = subjectMissing(profile, record.subject);
  const items = baseline.criteria.items.map((criterion, index) => {
    const source = baselineSource(index);
    const progress = record.criterionProgress[criterion.id];
    const status = progress?.status ?? "not-assessed";
    let missing: BaselineMissing[] = [];
    if (source === "subject") missing = subject;
    else if (!progress?.evidenceStatement?.trim()) {
      missing = [{ label: "Statement" }];
    }
    // A conclusion somebody recorded (an imported "not met") is theirs: it
    // is never replaced, and it keeps the criterion open.
    if (status !== "not-assessed" && !passing.includes(status)) {
      const label =
        statuses.find((option) => option.value === status)?.label ?? status;
      missing = [...missing, { label: `Recorded as ${label}` }];
    }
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
 * then. A preset passing status that nothing reported is taken back; a
 * status that is neither (a recorded "not met" or "partial") is left as it
 * is. Returns the same record when nothing changes, and always when the
 * baseline is not a reported one.
 */
export const withReportedBaseline = <Stored extends Record_>(
  model: Model,
  profile: AssessmentProfileData,
  record: Stored,
): Stored => {
  const report = baselineReport(model, profile, record);
  if (!report) return record;
  const allPassing = passingStatuses(profile);
  const passing = allPassing[0] ?? "met";
  let criterionProgress = record.criterionProgress;
  for (const item of report.items) {
    const current = criterionProgress[item.criterion.id];
    const recorded = current?.status ?? "not-assessed";
    if (recorded !== "not-assessed" && !allPassing.includes(recorded)) continue;
    const status = item.established ? passing : "not-assessed";
    if (recorded === status) continue;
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
 * Where the baseline is reported, its missing inputs always head the list,
 * whatever the target, so a higher level never hides them.
 */
export const openItemsForLevel = (
  model: Model,
  record: Record_,
  profile: AssessmentProfileData,
  targetLevel: number,
): OpenItem[] => {
  const report = baselineReport(model, profile, record);
  if (!report) {
    return openItemsThroughLevel(model, record, profile, targetLevel);
  }
  const reported = report.items.flatMap((item) =>
    item.missing.map(({ label, fieldKey }): OpenItem => ({
      level: report.level,
      criterionId: item.criterion.id,
      kind:
        item.source === "subject" && fieldKey ? "field" : "criterion-evidence",
      fieldKey,
      label: item.source === "subject" ? `Subject: ${label}` : label,
    })),
  );
  return targetLevel > report.level
    ? [
        ...reported,
        ...openItemsThroughLevel(model, record, profile, targetLevel),
      ]
    : reported;
};

/**
 * The staircase with the baseline step following the report: where the
 * baseline is reported, its state on screen has this one source, also when
 * a higher level has been reached.
 */
export const withBaselineState = (
  visualization: MaturityGateLevel[],
  report: BaselineReport | null,
): MaturityGateLevel[] =>
  report
    ? visualization.map((entry) => {
        if (entry.level !== report.level) return entry;
        const reported = report.items.filter((item) => item.established).length;
        return {
          ...entry,
          status: report.established ? "established" : "incomplete",
          statusLabel: report.established ? "Established" : "Not reported yet",
          criteriaMet: reported,
          completionPercentage: Math.round(
            (reported / Math.max(1, report.items.length)) * 100,
          ),
        };
      })
    : visualization;
