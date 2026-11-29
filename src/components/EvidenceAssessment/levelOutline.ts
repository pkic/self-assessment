// The order in which a level tab shows its items: every question group in
// model order, each question in place, and each criterion's conclusion right
// after the last question it depends on.
import type {
  EvidenceCriterion,
  EvidenceLevel,
  EvidenceQuestion,
  EvidenceQuestionGroup,
} from "./types";

export type LevelEntry =
  | {
      kind: "question";
      question: EvidenceQuestion;
      groupKind: EvidenceQuestionGroup["kind"];
      /** The criteria this question decides. */
      criterionIds: string[];
    }
  | {
      /** A question no criterion depends on: detail for the report. */
      kind: "detail";
      question: EvidenceQuestion;
      groupKind: EvidenceQuestionGroup["kind"];
    }
  | { kind: "conclusion"; criterion: EvidenceCriterion };

export interface LevelSection {
  id: string;
  /** The question group's name; absent for criteria without questions. */
  name?: string;
  entries: LevelEntry[];
}

export const levelOutline = (
  level: Pick<EvidenceLevel, "criteria" | "assessment">,
): LevelSection[] => {
  const criteria = level.criteria.items;
  const questionIds = new Set(
    level.assessment.groups.flatMap((group) =>
      group.questions.map((question) => question.id),
    ),
  );
  const deciding = new Map<string, string[]>();
  const lastQuestion = new Map<string, string>();
  const order = level.assessment.groups.flatMap((group) =>
    group.questions.map((question) => question.id),
  );
  for (const criterion of criteria) {
    const linked = (criterion.assessmentQuestionIds ?? []).filter((id) =>
      questionIds.has(id),
    );
    for (const id of linked) {
      deciding.set(id, [...(deciding.get(id) ?? []), criterion.id]);
    }
    const last = order.filter((id) => linked.includes(id)).pop();
    if (last) lastQuestion.set(criterion.id, last);
  }

  const sections: LevelSection[] = level.assessment.groups.map((group) => ({
    id: group.id,
    name: group.name,
    entries: group.questions.flatMap((question): LevelEntry[] => {
      const criterionIds = deciding.get(question.id);
      if (!criterionIds) {
        return [{ kind: "detail", question, groupKind: group.kind }];
      }
      return [
        { kind: "question", question, groupKind: group.kind, criterionIds },
        ...criteria
          .filter((criterion) => lastQuestion.get(criterion.id) === question.id)
          .map((criterion): LevelEntry => ({ kind: "conclusion", criterion })),
      ];
    }),
  }));
  const unlinked = criteria.filter(
    (criterion) => !lastQuestion.has(criterion.id),
  );
  if (unlinked.length > 0) {
    sections.push({
      id: "criteria",
      entries: unlinked.map((criterion) => ({ kind: "conclusion", criterion })),
    });
  }
  return sections;
};
