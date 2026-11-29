// Pure helpers for walking through an assessment: the order questions are
// asked in, what still stands between a record and a level, the short form of
// a question's guidance, and reuse of files already attached. Nothing here
// decides a level (that is the scoring strategy) or changes what is stored.
import { evidenceMediaTypeAllowed } from "../../assessment-engine/evidence";
import {
  criterionHasEvidence,
  emptyCriterionProgress,
} from "../../assessment-engine/methodologies/cumulativeGates";
import {
  fieldAnswerDoesNotSupport,
  hasQuestionValue,
  validQuestionFieldValue,
} from "../../assessment-engine/question-values";
import type { AssessmentProfileData } from "../../assessment-engine/types";
import {
  evidenceRequiredFromLevel,
  passingQuestionFindings,
  passingStatuses,
  questionFindingsExplicit,
} from "./assessmentView";
import { emptyQuestionProgress } from "./questionResponse";
import type {
  AssessmentEvidenceFile,
  EvidenceAssessmentRecord,
  EvidenceCriterion,
  EvidenceLevel,
  EvidenceModelData,
  EvidenceQuestion,
  EvidenceQuestionField,
  EvidenceQuestionGroup,
  EvidenceQuestionProgress,
} from "./types";

type RecordProgress = Pick<
  EvidenceAssessmentRecord,
  "criterionProgress" | "questionProgress" | "evidenceFiles"
>;

export interface PlannedQuestion {
  question: EvidenceQuestion;
  kind: EvidenceQuestionGroup["kind"];
  groupId: string;
  /**
   * The criterion that shows this question's form: the first one in the
   * level that links it. Later criteria only refer to it.
   */
  shownUnder: string;
}

/**
 * The linked questions of each criterion of a level, in the order of the
 * model's question groups instead of the criterion's link order.
 */
export const criterionQuestionPlan = (
  level: Pick<EvidenceLevel, "criteria" | "assessment">,
): Record<string, PlannedQuestion[]> => {
  const ordered = level.assessment.groups.flatMap((group) =>
    group.questions.map((question) => ({
      question,
      kind: group.kind,
      groupId: group.id,
    })),
  );
  const shownUnder = new Map<string, string>();
  const plan: Record<string, PlannedQuestion[]> = {};
  for (const criterion of level.criteria.items) {
    const linked = new Set(criterion.assessmentQuestionIds ?? []);
    plan[criterion.id] = ordered
      .filter(({ question }) => linked.has(question.id))
      .map((entry) => {
        if (!shownUnder.has(entry.question.id)) {
          shownUnder.set(entry.question.id, criterion.id);
        }
        return { ...entry, shownUnder: shownUnder.get(entry.question.id)! };
      });
  }
  return plan;
};

const ABBREVIATION = /\b(?:e\.g|i\.e|etc|vs|cf)\.$/i;
// A short remainder is not worth a disclosure, and often holds the rule.
const SHORT_REST = 200;

const count = (text: string, pattern: RegExp): number =>
  text.match(pattern)?.length ?? 0;

/** Whether cutting here leaves no Markdown emphasis, code or link open. */
const markdownBalanced = (text: string): boolean =>
  count(text, /\*\*/g) % 2 === 0 &&
  count(text.replace(/\*\*/g, ""), /\*/g) % 2 === 0 &&
  count(text, /`/g) % 2 === 0 &&
  count(text, /\[/g) === count(text, /\]/g);

/**
 * Splits guidance into its first sentence and the rest, so the rest can sit
 * behind a disclosure. `rest` is empty when the guidance is short, does not
 * start with a plain sentence, or would hide bold text: the model sets its
 * deciding rules in bold, and a rule is never folded away. Sentence ends inside parentheses, after
 * abbreviations and inside numbers or URLs do not count.
 */
export const splitGuidance = (
  guidance: string,
): { lead: string; rest: string } => {
  const text = guidance.trim();
  const whole = { lead: text, rest: "" };
  const paragraphEnd = text.search(/\n\s*\n/);
  const paragraph = paragraphEnd === -1 ? text : text.slice(0, paragraphEnd);
  if (/^(?:[-*+] |\d+\. |#|\||>|```)/.test(paragraph)) return whole;
  let cut = markdownBalanced(paragraph) ? paragraph.length : -1;
  let depth = 0;
  for (let index = 0; index < paragraph.length; index += 1) {
    const character = paragraph[index];
    if (character === "(") depth += 1;
    if (character === ")") depth = Math.max(0, depth - 1);
    if (depth > 0 || !".?!".includes(character)) continue;
    let end = index + 1;
    while (end < paragraph.length && "\"'”*_".includes(paragraph[end])) {
      end += 1;
    }
    if (end < paragraph.length && !/\s/.test(paragraph[end])) continue;
    if (ABBREVIATION.test(paragraph.slice(0, index + 1))) continue;
    if (!markdownBalanced(paragraph.slice(0, end))) continue;
    cut = end;
    break;
  }
  if (cut === -1) return whole;
  const rest = text.slice(cut).trim();
  return rest.length < SHORT_REST || rest.includes("**")
    ? whole
    : { lead: text.slice(0, cut).trim(), rest };
};

/**
 * Files already in the assessment that this owner could attach without
 * uploading again: not attached here yet and of an accepted media type.
 */
export const reusableEvidenceFiles = (
  evidenceFiles: AssessmentEvidenceFile[],
  attachedIds: string[],
  acceptedMediaTypes: string[] = ["*/*"],
): AssessmentEvidenceFile[] =>
  evidenceFiles.filter(
    (file) =>
      !attachedIds.includes(file.id) &&
      evidenceMediaTypeAllowed(file.mediaType, acceptedMediaTypes),
  );

export interface EvidenceOwnerRef {
  kind: "criterion" | "question";
  id: string;
}

/**
 * Attaches files to a criterion or question. A file whose SHA-256 is already
 * in the assessment is not stored again: the owner points at the stored copy.
 * Uploading a file and picking a stored one both go through here, so the
 * record ends up the same either way.
 */
export const attachEvidenceFiles = <Stored extends RecordProgress>(
  record: Stored,
  owner: EvidenceOwnerRef,
  files: AssessmentEvidenceFile[],
): Stored => {
  const known = new Map(
    record.evidenceFiles.map((file) => [file.sha256, file.id]),
  );
  const fresh: AssessmentEvidenceFile[] = [];
  const ids: string[] = [];
  for (const file of files) {
    const existing = known.get(file.sha256);
    if (existing) {
      ids.push(existing);
    } else {
      known.set(file.sha256, file.id);
      fresh.push(file);
      ids.push(file.id);
    }
  }
  const appendIds = (current: string[]) => [
    ...current,
    ...ids.filter((id) => !current.includes(id)),
  ];
  const evidenceFiles = [...record.evidenceFiles, ...fresh];
  if (owner.kind === "criterion") {
    const progress =
      record.criterionProgress[owner.id] ?? emptyCriterionProgress();
    return {
      ...record,
      evidenceFiles,
      criterionProgress: {
        ...record.criterionProgress,
        [owner.id]: {
          ...progress,
          evidenceIds: appendIds(progress.evidenceIds),
        },
      },
    };
  }
  const progress = record.questionProgress[owner.id] ?? emptyQuestionProgress();
  return {
    ...record,
    evidenceFiles,
    questionProgress: {
      ...record.questionProgress,
      [owner.id]: { ...progress, evidenceIds: appendIds(progress.evidenceIds) },
    },
  };
};

export type OpenItemKind =
  | "conclusion"
  | "criterion-evidence"
  | "answer"
  | "field"
  | "invalid"
  | "rule"
  | "file"
  | "non-supporting"
  | "finding";

/** One thing that keeps a criterion from counting towards its level. */
export interface OpenItem {
  level: number;
  criterionId: string;
  kind: OpenItemKind;
  /** Set for everything a linked question still needs. */
  questionId?: string;
  /** Set when one response field is missing, invalid or non-supporting. */
  fieldKey?: string;
  /** Names what is open, for example "1.2.1 Release notes URL". */
  label: string;
}

type QuestionItem = Pick<OpenItem, "kind" | "fieldKey" | "label">;

const answerLabel = (
  field: EvidenceQuestionField,
  value: string | string[],
): string =>
  (Array.isArray(value) ? value : [value])
    .map((answer) => {
      if (field.type === "boolean") return answer === "yes" ? "Yes" : "No";
      return (
        field.options?.find((option) => option.value === answer)?.label ??
        answer
      );
    })
    .join(", ");

/**
 * Answers the model marks as not supporting the criterion, by field. The
 * scoring strategy only applies them when findings are derived from answers.
 */
export const nonSupportingAnswers = (
  question: EvidenceQuestion,
  progress: EvidenceQuestionProgress | undefined,
): { fieldKey: string; label: string; answer: string }[] =>
  (question.response?.fields ?? []).flatMap((field) => {
    const value = progress?.values[field.key];
    return value !== undefined && fieldAnswerDoesNotSupport(field, value)
      ? [
          {
            fieldKey: field.key,
            label: field.label,
            answer: answerLabel(field, value),
          },
        ]
      : [];
  });

/**
 * Why a linked question does not support its criterion yet. Mirrors the
 * question gate of the scoring strategy: the list is empty exactly when the
 * strategy counts the question as supporting.
 */
export const questionOpenItems = (
  question: EvidenceQuestion,
  progress: EvidenceQuestionProgress | undefined,
  evidenceFiles: Pick<AssessmentEvidenceFile, "id">[],
  findings: { explicit: boolean; passing: string[] },
): QuestionItem[] => {
  const response = question.response;
  const values = progress?.values ?? {};
  const items: QuestionItem[] = [];
  for (const field of response?.fields ?? []) {
    const value = values[field.key];
    if (!hasQuestionValue(value)) {
      if (field.required) {
        items.push({ kind: "field", fieldKey: field.key, label: field.label });
      }
    } else if (!validQuestionFieldValue(field, value!)) {
      items.push({
        kind: "invalid",
        fieldKey: field.key,
        label: `${field.label} is not valid`,
      });
    }
  }
  for (const rule of response?.rules ?? []) {
    if (!rule.fields.some((key) => hasQuestionValue(values[key]))) {
      items.push({ kind: "rule", label: rule.message });
    }
  }
  if (
    response?.evidence?.required &&
    !(progress?.evidenceIds ?? []).some((id) =>
      evidenceFiles.some((file) => file.id === id),
    )
  ) {
    items.push({ kind: "file", label: `${response.evidence.label} (file)` });
  }
  const unanswered = response
    ? !progress
    : !Object.values(values).some(hasQuestionValue);
  if (items.length === 0 && unanswered) {
    items.push({ kind: "answer", label: "No answer recorded" });
  }
  if (findings.explicit) {
    if (!findings.passing.includes(progress?.finding ?? "not-assessed")) {
      items.push({ kind: "finding", label: "Assessment finding" });
    }
    return items;
  }
  for (const entry of nonSupportingAnswers(question, progress)) {
    items.push({
      kind: "non-supporting",
      fieldKey: entry.fieldKey,
      label: `${entry.label}: "${entry.answer}" does not support the criterion`,
    });
  }
  return items;
};

/**
 * Everything that keeps one criterion from counting: its conclusion, its own
 * evidence, and each linked question's missing fields, files and
 * non-supporting answers. Empty exactly when the scoring strategy reports the
 * criterion as met.
 */
export const criterionOpenItems = (
  level: Pick<EvidenceLevel, "number" | "assessment">,
  criterion: EvidenceCriterion,
  record: RecordProgress,
  profile: AssessmentProfileData,
): OpenItem[] => {
  const base = { level: level.number, criterionId: criterion.id };
  const progress = record.criterionProgress[criterion.id];
  const items: OpenItem[] = [];
  const questions = new Map(
    level.assessment.groups.flatMap((group) =>
      group.questions.map((question) => [question.id, question] as const),
    ),
  );
  const findings = {
    explicit: questionFindingsExplicit(profile),
    passing: passingQuestionFindings(profile),
  };
  // Questions in model group order, the order they are asked in.
  const linked = new Set(criterion.assessmentQuestionIds ?? []);
  for (const [questionId, question] of questions) {
    if (!linked.delete(questionId)) continue;
    for (const item of questionOpenItems(
      question,
      record.questionProgress[questionId],
      record.evidenceFiles,
      findings,
    )) {
      items.push({
        ...base,
        ...item,
        questionId,
        label: `${questionId} ${item.label}`,
      });
    }
  }
  for (const questionId of linked) {
    items.push({
      ...base,
      kind: "answer",
      questionId,
      label: `${questionId} is not a question of this level`,
    });
  }
  if (
    level.number >= evidenceRequiredFromLevel(profile) &&
    !criterionHasEvidence(progress, record.evidenceFiles)
  ) {
    items.push({
      ...base,
      kind: "criterion-evidence",
      label: "Evidence statement or file",
    });
  }
  if (!progress || !passingStatuses(profile).includes(progress.status)) {
    items.push({ ...base, kind: "conclusion", label: "Conclusion" });
  }
  return items;
};

/**
 * Everything still open before `targetLevel` is established: the open items
 * of that level and of every level below it, in walkthrough order. Like the
 * scoring strategy, a target above the baseline level does not wait for the
 * baseline's own criteria; they are listed only when the baseline is the
 * target.
 */
export const openItemsThroughLevel = (
  model: Pick<EvidenceModelData, "levels" | "scoring">,
  record: RecordProgress,
  profile: AssessmentProfileData,
  targetLevel: number,
): OpenItem[] => {
  const configured = profile.runtime.methodology.parameters?.baselineLevel;
  const baseline =
    typeof configured === "number" ? configured : model.scoring.minimumLevel;
  return [...model.levels]
    .sort((a, b) => a.number - b.number)
    .filter(
      (level) =>
        level.number <= targetLevel &&
        (level.number > baseline || targetLevel <= baseline),
    )
    .flatMap((level) =>
      level.criteria.items.flatMap((criterion) =>
        criterionOpenItems(level, criterion, record, profile),
      ),
    );
};
