import type {
  EvidenceAssessmentRecord,
  EvidenceModelData,
  EvidenceQuestionField,
} from "./types";

export const completePqcmmSubject = (
  assessment: EvidenceAssessmentRecord,
): EvidenceAssessmentRecord => {
  assessment.subject.productName ||= "Example product";
  assessment.subject.productVersion ||= "1.0.0";
  assessment.subject.assessmentDate ||= "2026-08-15";
  assessment.subject.cpe ||= "cpe:2.3:a:example:product:1.0.0:*:*:*:*:*:*:*";
  return assessment;
};

const sampleAnswer = (field: EvidenceQuestionField): string | string[] => {
  if (field.type === "multiselect") return [field.options?.[0]?.value ?? ""];
  if (field.type === "date") return "2027-06-30";
  if (field.type === "url") return "https://example.com/evidence";
  if (field.type === "cpe-2.3") {
    return "cpe:2.3:a:example:gateway:4.2:*:*:*:*:*:*:*";
  }
  if (field.type === "package-url") return "pkg:generic/example/gateway@4.2";
  if (field.type === "boolean") {
    return field.nonSupportingValues?.includes(true) ? "no" : "yes";
  }
  if (field.type === "number") return "1";
  if (field.type === "duration") return "1|year";
  if (field.type === "select") {
    // The first option the model does not mark as non-supporting.
    return (
      field.options?.find(
        (option) => !field.nonSupportingValues?.includes(option.value),
      )?.value ?? ""
    );
  }
  return "Test response";
};

/**
 * Marks every criterion up to `target` as met with an evidence statement and
 * answers each linked question: all required fields, the first field of each
 * "at least one" rule, and one shared file where a file is required.
 */
export const completeLevels = (
  assessment: EvidenceAssessmentRecord,
  model: EvidenceModelData,
  target: number,
): EvidenceAssessmentRecord => {
  for (const level of model.levels.filter((item) => item.number <= target)) {
    const questions = level.assessment.groups.flatMap(
      (group) => group.questions,
    );
    for (const criterion of level.criteria.items) {
      assessment.criterionProgress[criterion.id] = {
        status: "met",
        evidenceStatement: `Evidence for ${criterion.id}`,
        notes: "",
        evidenceIds: [],
      };
      for (const questionId of criterion.assessmentQuestionIds ?? []) {
        const response = questions.find(
          ({ id }) => id === questionId,
        )!.response!;
        const ruleFields = (response.rules ?? []).map((rule) => rule.fields[0]);
        const needsFile = Boolean(response.evidence?.required);
        if (needsFile && assessment.evidenceFiles.length === 0) {
          assessment.evidenceFiles.push({
            id: "fixture-file",
            name: "fixture.json",
            mediaType: "application/json",
            size: 0,
            sha256: "0".repeat(64),
            addedAt: "2026-08-15T00:00:00.000Z",
            dataBase64: "",
          });
        }
        assessment.questionProgress[questionId] = {
          finding: "not-assessed",
          values: Object.fromEntries(
            response.fields
              .filter(
                (field) => field.required || ruleFields.includes(field.key),
              )
              .map((field) => [field.key, sampleAnswer(field)]),
          ),
          evidenceIds: needsFile ? ["fixture-file"] : [],
        };
      }
    }
  }
  return assessment;
};
