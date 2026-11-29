import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { evidenceCriterionPolicy } from "../../assessment-engine/profile";
import type { GatedMaturityScore } from "../../assessment-engine/methodologies/cumulativeGates";
import { emptyCriterionProgress } from "../../assessment-engine/methodologies/cumulativeGates";
import type { AssessmentProfileData } from "../../assessment-engine/types";
import { Button, Card, TextArea } from "../ui";
import { CriterionCard, QuestionCard } from "./AssessmentItemCards";
import {
  evidenceRequiredFromLevel,
  levelStatusLabel,
  passingStatuses,
} from "./assessmentView";
import type { BaselineReport } from "./baseline";
import { plainText } from "./criterionLabel";
import { levelOutline, type LevelEntry } from "./levelOutline";
import { modelPageUrl } from "./model";
import { questionIsAnswered } from "./questionResponse";
import type { OpenItem } from "./walkthrough";
import type {
  EvidenceAssessmentRecord,
  EvidenceCriterionProgress,
  EvidenceLevel,
  EvidenceModelData,
  EvidenceQuestionProgress,
} from "./types";
import "./GatedAssessment.module.scss";

const baselineStateLabel = (report: BaselineReport): string =>
  report.established ? "Established" : "Not reported yet";

export type EvidenceOwner = {
  kind: "criterion" | "question";
  id: string;
  acceptedMediaTypes?: string[];
  maxFiles?: number;
};

interface Props {
  model: EvidenceModelData;
  level: EvidenceLevel;
  profile: AssessmentProfileData;
  record: EvidenceAssessmentRecord;
  score: GatedMaturityScore;
  /** Set when this level is the reported baseline: no conclusions. */
  baseline: BaselineReport | null;
  /** Open items of this level's criteria, for the blockers under each. */
  openItems: OpenItem[];
  criterionPolicy: ReturnType<typeof evidenceCriterionPolicy> | undefined;
  onUpdateCriterion: (
    id: string,
    update: Partial<EvidenceCriterionProgress>,
  ) => void;
  onUpdateQuestion: (
    id: string,
    update: Partial<EvidenceQuestionProgress>,
  ) => void;
  onAddEvidence: (owner: EvidenceOwner, files: FileList) => Promise<void>;
  onPickEvidence: (owner: EvidenceOwner, evidenceId: string) => void;
  onRemoveEvidence: (owner: EvidenceOwner, evidenceId: string) => void;
  onOpenSubject: () => void;
}

/**
 * What establishes the baseline level and what is still missing. There is
 * no conclusion to choose: each line follows what has been reported.
 */
const BaselineReportCard: React.FC<{
  report: BaselineReport;
  record: EvidenceAssessmentRecord;
  onStatement: (criterionId: string, statement: string) => void;
  onOpenSubject: () => void;
}> = ({ report, record, onStatement, onOpenSubject }) => (
  <Card
    as="section"
    padding="lg"
    className="pkimm-gated-baseline"
    aria-labelledby="pkimm-gated-baseline-heading"
  >
    <h3 id="pkimm-gated-baseline-heading">
      What establishes Level {report.level}
    </h3>
    <p className="pkimm-gated-muted">
      This level is established by what you report. There is nothing to conclude
      here, and nothing is filled in for you.
    </p>
    <ol className="pkimm-gated-baseline__list">
      {report.items.map((item) => (
        <li key={item.criterion.id}>
          <div
            className="pkimm-gated-baseline__text"
            id={`criterion-${item.criterion.id}`}
          >
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {item.criterion.text}
            </ReactMarkdown>
          </div>
          <span
            className={`pkimm-gated-state pkimm-gated-state--${
              item.established ? "done" : "todo"
            }`}
          >
            {item.established ? "Reported" : "Missing"}
          </span>
          {item.source === "statement" &&
          item.missing.some((entry) => entry.label.startsWith("Recorded")) ? (
            <p className="pkimm-gated-baseline__input">
              {item.missing
                .filter((entry) => entry.label.startsWith("Recorded"))
                .map((entry) => entry.label)
                .join(", ")}{" "}
              in this record. That conclusion is kept as it is.
            </p>
          ) : null}
          {item.source === "subject" ? (
            <div className="pkimm-gated-baseline__input">
              {item.missing.length > 0 ? (
                <p>
                  Still missing on the Subject tab:{" "}
                  {item.missing.map((entry) => entry.label).join(", ")}.
                </p>
              ) : (
                <p>Reported on the Subject tab.</p>
              )}
              <Button size="sm" onClick={onOpenSubject}>
                {item.missing.length > 0
                  ? "Complete the subject"
                  : "Open Subject"}
              </Button>
            </div>
          ) : (
            <div className="pkimm-gated-baseline__input">
              <TextArea
                label={`Statement for ${item.criterion.id}`}
                hint="Give the statement in your own words. It appears in the report as you write it."
                rows={3}
                value={
                  record.criterionProgress[item.criterion.id]
                    ?.evidenceStatement ?? ""
                }
                onChange={(event) =>
                  onStatement(item.criterion.id, event.target.value)
                }
              />
            </div>
          )}
        </li>
      ))}
    </ol>
    <p className="pkimm-gated-baseline__result" aria-live="polite">
      {report.established
        ? `Level ${report.level} is established.`
        : `Level ${report.level} is not established yet: ${report.items
            .filter((item) => !item.established)
            .map((item) =>
              item.source === "subject"
                ? `subject (${item.missing.map((entry) => entry.label).join(", ")})`
                : `${item.criterion.id} (${item.missing
                    .map((entry) => entry.label.toLowerCase())
                    .join(", ")})`,
            )
            .join("; ")}.`}
    </p>
  </Card>
);

export const GatedLevelTab: React.FC<Props> = ({
  model,
  level,
  profile,
  record,
  score,
  baseline,
  openItems,
  criterionPolicy,
  onUpdateCriterion,
  onUpdateQuestion,
  onAddEvidence,
  onPickEvidence,
  onRemoveEvidence,
  onOpenSubject,
}) => {
  const levelResult = score.levelResults.find(
    (entry) => entry.level === level.number,
  );
  const headingId = `pkimm-gated-level-${level.number}`;
  const pageUrl = modelPageUrl(model, level.sourcePage);
  const evidenceRequired = level.number >= evidenceRequiredFromLevel(profile);

  const questionCard = (
    entry: Extract<LevelEntry, { kind: "question" | "detail" }>,
  ) => {
    const { question } = entry;
    const owner = { kind: "question" as const, id: question.id };
    return (
      <QuestionCard
        question={question}
        kind={entry.groupKind}
        profile={profile}
        layout={entry.kind === "detail" ? "panel" : "card"}
        decides={entry.kind === "question"}
        progress={record.questionProgress[question.id]}
        evidenceFiles={record.evidenceFiles}
        onUpdate={(update) => onUpdateQuestion(question.id, update)}
        onAddEvidence={(limits, files) =>
          onAddEvidence({ ...owner, ...limits }, files)
        }
        onPickEvidence={(limits, id) =>
          onPickEvidence({ ...owner, ...limits }, id)
        }
        onRemoveEvidence={(id) => onRemoveEvidence(owner, id)}
      />
    );
  };

  const renderEntry = (entry: LevelEntry) => {
    if (entry.kind === "question") {
      return (
        <React.Fragment key={entry.question.id}>
          {questionCard(entry)}
        </React.Fragment>
      );
    }
    if (entry.kind === "detail") {
      const { question } = entry;
      const answered = questionIsAnswered(
        question,
        entry.groupKind,
        profile,
        record.questionProgress[question.id],
        record.evidenceFiles,
      );
      return (
        <details key={question.id} className="pkimm-gated-detail">
          <summary>
            <span className="pkimm-gated-detail__text">
              {plainText(question.question)}
            </span>
            <span className="pkimm-gated-detail__note">
              {answered ? "Answered" : "Report detail, optional"}
            </span>
          </summary>
          <div className="pkimm-gated-detail__body">{questionCard(entry)}</div>
        </details>
      );
    }
    // The baseline has no conclusions; its criteria are reported above.
    if (baseline) return null;
    const { criterion } = entry;
    const owner = { kind: "criterion" as const, id: criterion.id };
    return (
      <CriterionCard
        key={criterion.id}
        criterion={criterion}
        progress={
          record.criterionProgress[criterion.id] ?? emptyCriterionProgress()
        }
        openItems={openItems.filter(
          (item) => item.criterionId === criterion.id,
        )}
        result={levelResult?.criteria?.find(
          (result) => result.id === criterion.id,
        )}
        policy={criterionPolicy}
        passingStatuses={passingStatuses(profile)}
        evidenceRequired={evidenceRequired}
        evidenceFiles={record.evidenceFiles}
        onUpdate={(update) => onUpdateCriterion(criterion.id, update)}
        onAddEvidence={(files) => onAddEvidence(owner, files)}
        onPickEvidence={(id) => onPickEvidence(owner, id)}
        onRemoveEvidence={(id) => onRemoveEvidence(owner, id)}
      />
    );
  };

  return (
    <div className="pkimm-gated-level">
      <Card as="section" padding="lg" aria-labelledby={headingId}>
        <p className="pkimm-gated-eyebrow">
          Level {level.number}
          <span>
            {" · "}
            {baseline
              ? baselineStateLabel(baseline)
              : levelStatusLabel(score, level.number)}
            {levelResult && !baseline
              ? ` · ${levelResult.criteriaMet} of ${levelResult.criteriaTotal} criteria met`
              : ""}
          </span>
        </p>
        <h2 id={headingId}>{level.name}</h2>
        <p>{level.summary}</p>
        {pageUrl ? (
          <a href={pageUrl} target="_blank" rel="noopener noreferrer">
            Read this level in the model
          </a>
        ) : null}
        {baseline ? null : (
          <div className="pkimm-gated-copy">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {level.criteria.introduction}
            </ReactMarkdown>
          </div>
        )}
      </Card>

      {baseline ? (
        <BaselineReportCard
          report={baseline}
          record={record}
          onStatement={(id, evidenceStatement) =>
            onUpdateCriterion(id, { evidenceStatement })
          }
          onOpenSubject={onOpenSubject}
        />
      ) : null}

      {levelOutline(level).map((section) => {
        const entries = section.entries.map(renderEntry).filter(Boolean);
        if (entries.length === 0) return null;
        const sectionId = `pkimm-gated-group-${section.id}`;
        return (
          <section
            key={section.id}
            className="pkimm-gated-group"
            aria-labelledby={sectionId}
          >
            <h3 id={sectionId}>{section.name ?? "Criteria"}</h3>
            {entries}
          </section>
        );
      })}

      {level.assessment.methodology ? (
        <details className="pkimm-gated-detail">
          <summary>
            <span className="pkimm-gated-detail__text">
              Assessment methodology record
            </span>
          </summary>
          <div className="pkimm-gated-detail__body">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {level.assessment.methodology}
            </ReactMarkdown>
          </div>
        </details>
      ) : null}

      {level.evidenceChecklist.items.length > 0 ? (
        <Card as="section" padding="lg" className="pkimm-gated-copy">
          <h3>Evidence checklist</h3>
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {level.evidenceChecklist.introduction}
          </ReactMarkdown>
          <ul>
            {level.evidenceChecklist.items.map((item) => (
              <li key={item.id}>
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {item.text}
                </ReactMarkdown>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
};
