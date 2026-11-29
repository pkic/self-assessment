import React from "react";
import { criterionLabel } from "./criterionLabel";
import { Page, Text, View } from "@react-pdf/renderer";
import { emptyCriterionProgress } from "../../assessment-engine/methodologies/cumulativeGates";
import { questionFindingsExplicit } from "./assessmentView";
import type { AssessmentProfileData } from "../../assessment-engine/types";
import { ReportPageNumber } from "./ReportPageNumber";
import { evidenceNames, plainReportText } from "./reportFormatting";
import { reportStyles as styles } from "./reportStyles";
import type { EvidenceAssessmentRecord, EvidenceLevel } from "./types";
import type { BaselineItem, BaselineReport } from "./baseline";
import {
  emptyQuestionProgress,
  questionResponseSummary,
  responseDefinition,
} from "./questionResponse";

interface Props {
  level: EvidenceLevel;
  profile: AssessmentProfileData;
  record: EvidenceAssessmentRecord;
  /** Set when this level is a reported baseline: it has no conclusions. */
  baseline?: BaselineReport | null;
}

/** What a reported baseline criterion prints instead of a conclusion. */
const reportedLines = (item: BaselineItem, statement: string): string[] => {
  const open = item.missing.map((entry) => entry.label).join(", ");
  const state = item.established ? "Reported" : `Not reported (${open})`;
  if (item.source === "subject") {
    return [state, "Given in the subject details of this report."];
  }
  return [state, `Statement: ${statement || "Not given"}`];
};

export const EvidenceLevelPage: React.FC<Props> = ({
  level,
  profile,
  record,
  baseline,
}) => (
  <Page size="A4" style={styles.page}>
    <Text style={styles.heading}>
      Level {level.number}: {level.name}
    </Text>
    <Text style={[styles.detail, styles.muted]}>
      {plainReportText(level.summary)}
    </Text>
    <Text style={styles.subheading}>Criteria</Text>
    {level.criteria.items.map((criterion) => {
      const progress =
        record.criterionProgress[criterion.id] ?? emptyCriterionProgress();
      const item = baseline?.items.find(
        (entry) => entry.criterion.id === criterion.id,
      );
      const reported = item
        ? reportedLines(item, progress.evidenceStatement?.trim() ?? "")
        : null;
      return (
        <View key={criterion.id} style={styles.item} wrap={false}>
          <View style={styles.itemHeader}>
            <Text style={styles.itemId}>{criterionLabel(criterion.id)}</Text>
            <Text style={styles.itemText}>
              {plainReportText(criterion.text)}
            </Text>
          </View>
          {reported ? (
            <>
              <Text style={styles.status}>{reported[0]}</Text>
              <Text style={styles.detail}>{reported[1]}</Text>
            </>
          ) : (
            <Text style={styles.status}>Status: {progress.status}</Text>
          )}
          {criterion.assessmentQuestionIds?.length ? (
            <Text style={styles.detail}>
              Assessment questions: {criterion.assessmentQuestionIds.join(", ")}
            </Text>
          ) : null}
          {reported ? null : (
            <>
              <Text style={styles.detail}>
                Evidence statement:{" "}
                {progress.evidenceStatement || "Not provided"}
              </Text>
              <Text style={styles.detail}>
                Evidence files: {evidenceNames(progress.evidenceIds, record)}
              </Text>
            </>
          )}
          {progress.notes ? (
            <Text style={styles.detail}>Notes: {progress.notes}</Text>
          ) : null}
        </View>
      );
    })}
    <Text style={styles.subheading}>
      {level.assessment.groups.every((group) => group.kind === "intake")
        ? "Intake questions"
        : "Assessment questions"}
    </Text>
    {level.assessment.groups.flatMap((group) =>
      group.questions.map((question) => {
        const progress =
          record.questionProgress[question.id] ?? emptyQuestionProgress();
        const response = questionResponseSummary(
          responseDefinition(question, group.kind, profile),
          progress,
        );
        const finding = questionFindingsExplicit(profile)
          ? profile.runtime.questions?.findings.find(
              (item) => item.value === progress.finding,
            )?.label
          : undefined;
        return (
          <View key={question.id} style={styles.item} wrap={false}>
            <View style={styles.itemHeader}>
              <Text style={styles.itemId}>{question.id}</Text>
              <Text style={styles.itemText}>
                {plainReportText(question.question)}
              </Text>
            </View>
            {finding ? (
              <Text style={styles.status}>Finding: {finding}</Text>
            ) : null}
            <Text style={styles.detail}>
              Response: {response || "Not answered"}
            </Text>
            <Text style={styles.detail}>
              Evidence files: {evidenceNames(progress.evidenceIds, record)}
            </Text>
          </View>
        );
      }),
    )}
    <ReportPageNumber />
  </Page>
);
